import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { machineContext } from "./service";
import { MachineError } from "./domain";
import { activeFaultStatuses, categorySchema, newFaultSchema, technicalStatusAfterService, updateFaultSchema, validateFaultTransition } from "./fault-domain";

const transaction = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 } as const;
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
function validTime(value: string) {
  const at = new Date(value);
  if (at.getTime() > Date.now() + 60000) throw new MachineError("Gelecek tarihli arıza / bakım işlemi kaydedilemez.");
  return at;
}
async function lockMachine(db: Prisma.TransactionClient, id: string) {
  await db.$queryRaw`SELECT "id" FROM "MachineAsset" WHERE "id" = ${id} FOR UPDATE`;
  const machine = await db.machineAsset.findUnique({ where: { id } });
  if (!machine) throw new MachineError("Makine bulunamadı.");
  if (machine.technicalStatus === "RETIRED") throw new MachineError("Envanterden çıkarılan makinede işlem yapılamaz.");
  return machine;
}
async function syncTechnicalStatus(db: Prisma.TransactionClient, machine: { id: string; technicalStatus: string }, outcome?: string) {
  const active = await db.machineFault.findMany({ where: { machineId: machine.id, status: { in: [...activeFaultStatuses] } }, select: { status: true, stopsOperation: true, severity: true } });
  const technicalStatus = technicalStatusAfterService(machine.technicalStatus, active, outcome);
  await db.machineAsset.update({ where: { id: machine.id }, data: { technicalStatus, version: { increment: 1 } } });
  return technicalStatus;
}
export async function createMachineFault(raw: unknown) {
  const { user } = await machineContext(true);
  const input = newFaultSchema.parse(raw);
  const at = validTime(input.reportedAt);
  return prisma.$transaction(async db => {
    const machine = await lockMachine(db, input.machineId);
    if (machine.version !== input.machineVersion) throw new MachineError("Makine değişti. Sayfayı yenileyip tekrar deneyin.");
    const category = await db.machineFaultCategory.findFirst({ where: { id: input.categoryId, isActive: true } });
    if (!category) throw new MachineError("Aktif bir arıza / bakım kategorisi seçin.");
    const placement = await db.machinePlacement.findFirst({ where: { machineId: machine.id, startedAt: { lte: at }, OR: [{ endedAt: null }, { endedAt: { gt: at } }] }, orderBy: { startedAt: "desc" } });
    if (!placement) throw new MachineError("Bu tarih için kayıtlı makine konumu yok. Tarihi kontrol edin.");
    const fault = await db.machineFault.create({ data: { machineId: machine.id, kind: input.kind, categoryId: category.id, categoryName: category.name,
      severity: input.severity, description: input.description, reportedAt: at, lastEventAt: at, stopsOperation: input.stopsOperation || input.severity === "CRITICAL",
      locationAtFault: json({ type: placement.locationType, label: placement.locationLabel, address: placement.locationAddress, branchId: placement.branchId, warehouseId: placement.warehouseId }),
      branchIdAtFault: placement.branchId, createdById: user.id } });
    const technicalStatus = await syncTechnicalStatus(db, machine);
    await db.machineActivityLog.create({ data: { machineId: machine.id, actorId: user.id, action: "SERVICE_REPORTED", newValue: json({ faultId: fault.id, ...input, technicalStatus, location: placement.locationLabel }), reason: input.description } });
    return fault.id;
  }, transaction);
}
export async function updateMachineFault(raw: unknown) {
  const { user } = await machineContext(true);
  const input = updateFaultSchema.parse(raw);
  const at = validTime(input.occurredAt);
  return prisma.$transaction(async db => {
    const initial = await db.machineFault.findUnique({ where: { id: input.faultId }, select: { machineId: true } });
    if (!initial) throw new MachineError("Arıza / bakım kaydı bulunamadı.");
    const machine = await lockMachine(db, initial.machineId);
    const fault = await db.machineFault.findUniqueOrThrow({ where: { id: input.faultId } });
    if (fault.version !== input.version) throw new MachineError("Arıza / bakım kaydı değişti. Sayfayı yenileyin.");
    validateFaultTransition(fault.status, input.status);
    const lastAt = fault.lastEventAt;
    if (at < lastAt) throw new MachineError("İşlem tarihi önceki arıza / bakım aşamasından önce olamaz.");
    if (fault.status === "REPAIRED" && input.outcome !== "REPAIRED") throw new MachineError("Onarılmış kayıt onarılamadı olarak kapatılamaz. Yeni arıza kaydı açın.");
    const completed = ["REPAIRED", "CLOSED"].includes(input.status);
    const data: Prisma.MachineFaultUpdateManyMutationInput = { status: input.status, lastEventAt: at, version: { increment: 1 } };
    if (input.status === "IN_REPAIR") data.repairStartedAt = at;
    if (completed) {
      data.outcome = input.outcome;
      data.workPerformed = input.workPerformed;
      data.replacedParts = input.replacedParts;
      data.repairNotes = input.repairNotes;
      data.serviceProvider = input.serviceProvider;
      data.repairCost = input.repairCost === undefined ? null : new Prisma.Decimal(input.repairCost);
      data.currency = input.currency;
      if (input.outcome === "REPAIRED") data.repairedAt = fault.repairedAt ?? at;
    }
    if (input.status === "CLOSED") { data.closedAt = at; data.closedById = user.id; }
    const result = await db.machineFault.updateMany({ where: { id: fault.id, version: input.version }, data });
    if (result.count !== 1) throw new MachineError("Kayıt eş zamanlı değişti. Sayfayı yenileyin.");
    const technicalStatus = await syncTechnicalStatus(db, machine, completed && fault.status !== "REPAIRED" ? input.outcome : undefined);
    await db.machineActivityLog.create({ data: { machineId: machine.id, actorId: user.id, action: "SERVICE_UPDATED", oldValue: json(fault), newValue: json({ ...input, technicalStatus }), reason: input.reason } });
    return machine.id;
  }, transaction);
}
export async function saveMachineFaultCategory(raw: unknown) {
  const { user } = await machineContext(true);
  if (!["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(user.role)) throw new MachineError("Kategori yönetimi için yetkili merkez yöneticisi gerekli.");
  const input = categorySchema.parse(raw);
  return prisma.$transaction(async db => {
    const old = input.id ? await db.machineFaultCategory.findUnique({ where: { id: input.id } }) : null;
    let id = input.id;
    if (!id) id = (await db.machineFaultCategory.create({ data: { name: input.name, isActive: input.isActive } })).id;
    else {
      if (input.version === undefined) throw new MachineError("Kategori sürümü eksik. Sayfayı yenileyin.");
      const changed = await db.machineFaultCategory.updateMany({ where: { id, version: input.version }, data: { name: input.name, isActive: input.isActive, version: { increment: 1 } } });
      if (changed.count !== 1) throw new MachineError("Kategori değişti. Sayfayı yenileyin.");
    }
    await db.auditLog.create({ data: { userId: user.id, action: input.id ? "UPDATE" : "CREATE", entityType: "MachineFaultCategory", entityId: id,
      description: "Makine arıza / bakım kategorisi kaydedildi.", oldValue: old ? JSON.stringify(old) : null, newValue: JSON.stringify(input) } });
    return id;
  }, transaction);
}
