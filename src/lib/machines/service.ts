import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { MachineError, commandSchema, machineAccess, machineSchema, isMachineHotel, transitionAllowed, type LocationInput, type LocationSnapshot } from "./domain";
import { activeFaultStatuses, assertNoFaultConflict } from "./fault-domain";

export async function machineContext(manage = false) {
  const user = await requirePermission(manage ? "machines.manage" : "machines.view");
  const access = machineAccess(user.role, user.permissions);
  if (!access.view || (manage && !access.manage)) throw new MachineError("Konsinye makine işlemi için yetkiniz yok.");
  const branchIds = access.scoped ? (await prisma.branchUser.findMany({ where: { userId: user.id }, select: { branchId: true } })).map(item => item.branchId) : null;
  return { user, access, branchIds, where: branchIds ? { currentBranchId: { in: branchIds } } satisfies Prisma.MachineAssetWhereInput : {} };
}

export async function machineLocations(db: Prisma.TransactionClient = prisma) {
  const [branches, warehouses] = await Promise.all([
    db.branch.findMany({ where: { archivedAt: null }, select: { id: true, branchName: true, city: true, concept: true, conceptType: true, conceptRelation: { select: { code: true } } }, orderBy: { branchName: "asc" } }),
    db.warehouse.findMany({ where: { archivedAt: null, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { hotels: branches.filter(isMachineHotel), warehouses };
}

async function location(db: Prisma.TransactionClient, input: LocationInput): Promise<LocationSnapshot> {
  if (input.type === "HOTEL") {
    const branch = await db.branch.findFirst({ where: { id: input.branchId, archivedAt: null }, select: { id: true, branchName: true, concept: true, conceptType: true, conceptRelation: { select: { code: true } } } });
    if (!branch || !isMachineHotel(branch)) throw new MachineError("Mevcut kayıtlardan geçerli bir otel seçin.");
    return { type: "HOTEL", branchId: branch.id, label: branch.branchName };
  }
  if (input.type === "WAREHOUSE") {
    const warehouse = await db.warehouse.findFirst({ where: { id: input.warehouseId, archivedAt: null, isActive: true }, select: { id: true, name: true } });
    if (!warehouse) throw new MachineError("Geçerli ve aktif bir depo seçin.");
    return { type: "WAREHOUSE", warehouseId: warehouse.id, label: warehouse.name };
  }
  return { type: input.type, label: input.label!, address: input.address };
}
function currentFields(value: LocationSnapshot | { type: "IN_TRANSIT"; label: string }) {
  return { currentLocationType: value.type, currentBranchId: "branchId" in value ? value.branchId ?? null : null,
    currentWarehouseId: "warehouseId" in value ? value.warehouseId ?? null : null, currentLocationLabel: value.label,
    currentLocationAddress: "address" in value ? value.address ?? null : null };
}
async function place(db: Prisma.TransactionClient, machineId: string, value: ReturnType<typeof currentFields>, at: Date, transferId?: string) {
  await db.machinePlacement.create({ data: { machineId, locationType: value.currentLocationType, branchId: value.currentBranchId, warehouseId: value.currentWarehouseId,
    locationLabel: value.currentLocationLabel, locationAddress: value.currentLocationAddress, startedAt: at, transferId } });
}
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const transaction = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 } as const;

export async function createMachines(raw: unknown) {
  const { user } = await machineContext(true);
  const inputs = machineSchema.array().min(1).max(100).parse(raw);
  return prisma.$transaction(async db => {
    const result: string[] = [];
    for (const input of inputs) {
      let code = input.assetCode;
      while (!code) {
        const [next] = await db.$queryRaw<{ n: bigint }[]>`SELECT nextval('"MachineAssetCodeSequence"') AS n`;
        const candidate = `ICB-MAK-${next.n.toString().padStart(3, "0")}`;
        if (!(await db.machineAsset.findUnique({ where: { assetCode: candidate }, select: { id: true } }))) code = candidate;
      }
      const loc = currentFields(await location(db, input.location));
      const at = new Date();
      const machine = await db.machineAsset.create({ data: { assetCode: code, name: input.name, brand: input.brand, model: input.model,
        serialNumber: input.serialNumber || null, technicalStatus: input.technicalStatus, ...loc,
        purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : null, warrantyUntil: input.warrantyUntil ? new Date(input.warrantyUntil) : null,
        commissionedAt: input.commissionedAt ? new Date(input.commissionedAt) : null, specifications: input.specifications, notes: input.notes } });
      await place(db, machine.id, loc, at);
      await db.machineActivityLog.create({ data: { machineId: machine.id, actorId: user.id, action: "CREATED", newValue: json(input), reason: "Envanter kaydı oluşturuldu." } });
      result.push(code);
    }
    return result;
  }, transaction);
}

export async function changeMachine(raw: unknown) {
  const { user } = await machineContext(true);
  const input = commandSchema.parse(raw);
  const at = new Date(input.occurredAt);
  if (at.getTime() > Date.now() + 60000) throw new MachineError("Gelecek tarihli fiziksel hareket kaydedilemez.");
  return prisma.$transaction(async db => {
    await db.$queryRaw`SELECT "id" FROM "MachineAsset" WHERE "id" = ${input.machineId} FOR UPDATE`;
    const machine = await db.machineAsset.findUnique({ where: { id: input.machineId }, include: { transfers: { where: { status: "IN_TRANSIT" } }, placements: { where: { endedAt: null } } } });
    if (!machine) throw new MachineError("Makine bulunamadı.");
    const transfer = machine.transfers[0];
    transitionAllowed(machine, input.version, !!transfer, input.command);
    if (machine.placements.length !== 1) throw new MachineError("Makinenin konum geçmişi kontrol edilmeli.");
    if (at < machine.placements[0].startedAt) throw new MachineError("İşlem tarihi son konum başlangıcından önce olamaz.");
    let fields: Prisma.MachineAssetUpdateManyMutationInput = {};
    if (input.command === "START") {
      if (!input.location || !input.transferReason) throw new MachineError("Hedef konumu ve transfer nedenini seçin.");
      const target = await location(db, input.location);
      const from = { type: machine.currentLocationType, branchId: machine.currentBranchId ?? undefined, warehouseId: machine.currentWarehouseId ?? undefined, label: machine.currentLocationLabel, address: machine.currentLocationAddress ?? undefined };
      if (JSON.stringify(currentFields(target)) === JSON.stringify(currentFields(from as LocationSnapshot))) throw new MachineError("Hedef mevcut konumla aynı olamaz.");
      const started = await db.machineTransfer.create({ data: { machineId: machine.id, fromLocation: json(from), toLocation: json(target), reason: input.transferReason, notes: input.reason, dispatchedAt: at, createdById: user.id } });
      await db.machinePlacement.update({ where: { id: machine.placements[0].id }, data: { endedAt: at } });
      fields = currentFields({ type: "IN_TRANSIT", label: `${machine.currentLocationLabel} → ${target.label}` });
      await place(db, machine.id, fields as ReturnType<typeof currentFields>, at, started.id);
    } else if (input.command === "DELIVER" || input.command === "CANCEL") {
      const snapshot = (input.command === "DELIVER" ? transfer.toLocation : transfer.fromLocation) as unknown as LocationSnapshot;
      const resolved = input.command === "DELIVER" ? await location(db, snapshot) : snapshot;
      fields = currentFields(resolved);
      await db.machineTransfer.update({ where: { id: transfer.id }, data: input.command === "DELIVER" ? { status: "DELIVERED", receivedAt: at, confirmedById: user.id } : { status: "CANCELLED", cancelledAt: at, cancellationReason: input.reason, confirmedById: user.id } });
      await db.machinePlacement.update({ where: { id: machine.placements[0].id }, data: { endedAt: at } });
      await place(db, machine.id, fields as ReturnType<typeof currentFields>, at, transfer.id);
    } else if (input.command === "STATUS") {
      if (!input.technicalStatus) throw new MachineError("Teknik durum seçin.");
      const activeFaults = await db.machineFault.findMany({ where: { machineId: machine.id, status: input.technicalStatus === "RETIRED" ? { not: "CLOSED" } : { in: [...activeFaultStatuses] } }, select: { status: true, stopsOperation: true, severity: true } });
      assertNoFaultConflict(input.technicalStatus, activeFaults);
      fields = { technicalStatus: input.technicalStatus };
    } else {
      if (!input.name || !input.brand || !input.model) throw new MachineError("Makine adı, marka ve model gerekli.");
      fields = { name: input.name, brand: input.brand, model: input.model, serialNumber: input.serialNumber || null, notes: input.notes };
    }
    const changed = await db.machineAsset.updateMany({ where: { id: machine.id, version: input.version }, data: { ...fields, version: { increment: 1 } } });
    if (changed.count !== 1) throw new MachineError("Kayıt eş zamanlı değişti. Yeniden deneyin.");
    await db.machineActivityLog.create({ data: { machineId: machine.id, actorId: user.id, action: input.command, oldValue: json({ status: machine.technicalStatus, location: machine.currentLocationLabel, version: machine.version }), newValue: json(fields), reason: input.reason } });
    return machine.id;
  }, transaction);
}
