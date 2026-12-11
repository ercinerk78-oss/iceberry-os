import { z } from "zod";
export const alertConfigSchema = z.object({ faultDays: z.number().int().min(1).max(365), transferHours: z.number().int().min(1).max(720), serviceDays: z.number().int().min(1).max(365), warrantyDays: z.number().int().min(1).max(365), version: z.number().int().min(0) }).strict();
export const defaultMachineAlerts = { faultDays: 3, transferHours: 24, serviceDays: 7, warrantyDays: 30, version: 0 };
type Fault = { id: string; status: string; reportedAt: Date; branchIdAtFault: string | null; categoryName: string };
type Machine = { id: string; assetCode: string; currentBranchId: string | null; currentLocationType: string; warrantyUntil: Date | null; faults: Fault[]; transfers: { id: string; dispatchedAt: Date }[]; placements: { id: string; startedAt: Date }[] };
export function machineAlertConditions(machine: Machine, config: typeof defaultMachineAlerts, branchIds: string[] | null, now = new Date()) {
  const alerts: { key: string; title: string; message: string }[] = [];
  if (branchIds && (!machine.currentBranchId || !branchIds.includes(machine.currentBranchId))) return alerts;
  const add = (key: string, title: string, message: string) => alerts.push({ key: `${machine.id}:${key}`, title: `${machine.assetCode} · ${title}`, message });
  const age = (date: Date) => now.getTime() - date.getTime();
  for (const fault of machine.faults) {
    if (branchIds && (!fault.branchIdAtFault || !branchIds.includes(fault.branchIdAtFault))) continue;
    if (!["OPEN", "WAITING_FOR_SERVICE", "IN_REPAIR"].includes(fault.status)) continue;
    add(`fault:${fault.id}`, "Açık arıza / bakım", fault.categoryName);
    if (age(fault.reportedAt) >= config.faultDays * 86400000) add(`aged:${fault.id}`, "Uzun süredir açık kayıt", `${config.faultDays} günlük eşik aşıldı. ${fault.categoryName}`);
  }
  for (const transfer of machine.transfers) if (age(transfer.dispatchedAt) >= config.transferHours * 3600000) add(`transfer:${transfer.id}`, "Bekleyen transfer", `${config.transferHours} saatlik teslim eşiği aşıldı.`);
  const placement = machine.placements[0];
  if (machine.currentLocationType === "SERVICE" && placement && age(placement.startedAt) >= config.serviceDays * 86400000) add(`service:${placement.id}`, "Serviste bekliyor", `${config.serviceDays} günlük servis eşiği aşıldı.`);
  if (machine.warrantyUntil) {
    const remaining = machine.warrantyUntil.getTime() - now.getTime();
    if (remaining >= 0 && remaining <= config.warrantyDays * 86400000) add(`warranty:${machine.warrantyUntil.toISOString()}`, "Garanti bitişi yaklaşıyor", `Garanti bitişi: ${machine.warrantyUntil.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}`);
  }
  return alerts;
}
