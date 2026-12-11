import { z } from "zod";
import { isEvaluationExcludedHotel } from "@/lib/branch-evaluation-eligibility";
export class MachineError extends Error {}

export const technicalLabels = { WORKING: "Çalışır", FAULTY: "Arızalı", IN_REPAIR: "Tamirde", OUT_OF_SERVICE: "Kullanım Dışı", RETIRED: "Envanterden Çıkarıldı" } as const;
export const locationLabels = { HOTEL: "Otelde", WAREHOUSE: "Merkez Depoda", SERVICE: "Teknik Serviste", OTHER: "Diğer / Geçici Lokasyon", IN_TRANSIT: "Transferde" } as const;
export const transferLabels = { IN_TRANSIT: "Transferde", DELIVERED: "Teslim Edildi", CANCELLED: "İptal Edildi" } as const;
export const transferReasons = { HOTEL_CHANGE: "Otel değişikliği", FAULT: "Arıza", MAINTENANCE: "Bakım", SEASON_END: "Sezon kapanışı", SEASON_START: "Sezon açılışı", OPERATIONAL: "Operasyonel ihtiyaç", OTHER: "Diğer" } as const;
export const locationSchema = z.object({
  type: z.enum(["HOTEL", "WAREHOUSE", "SERVICE", "OTHER"]),
  branchId: z.string().max(100).optional(), warehouseId: z.string().max(100).optional(),
  label: z.string().trim().max(200).optional(), address: z.string().trim().max(1000).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.type === "HOTEL" ? !value.branchId || !!value.warehouseId : value.type === "WAREHOUSE" ? !value.warehouseId || !!value.branchId : !value.label || !!value.branchId || !!value.warehouseId)
    ctx.addIssue({ code: "custom", message: "Konum türüne uygun otel, depo veya dış konum seçin." });
});
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value).optional();
export const machineSchema = z.object({
  assetCode: z.string().trim().toUpperCase().regex(/^ICB-MAK-\d{3,9}$/).optional(),
  name: z.string().trim().min(2).max(150), brand: z.string().trim().min(1).max(100), model: z.string().trim().min(1).max(100),
  serialNumber: z.string().trim().toUpperCase().max(150).optional(),
  technicalStatus: z.enum(["WORKING", "FAULTY", "IN_REPAIR", "OUT_OF_SERVICE"]).default("WORKING"),
  location: locationSchema, purchaseDate: date, warrantyUntil: date, commissionedAt: date,
  specifications: z.string().max(4000).optional(), notes: z.string().max(4000).optional(),
}).strict();
export const commandSchema = z.object({
  machineId: z.string().min(1).max(100), version: z.number().int().min(0),
  command: z.enum(["START", "DELIVER", "CANCEL", "STATUS", "EDIT"]),
  reason: z.string().trim().min(3).max(1000),
  location: locationSchema.optional(), transferReason: z.enum(Object.keys(transferReasons) as [keyof typeof transferReasons, ...(keyof typeof transferReasons)[]]).optional(),
  occurredAt: z.iso.datetime(), technicalStatus: z.enum(Object.keys(technicalLabels) as [keyof typeof technicalLabels, ...(keyof typeof technicalLabels)[]]).optional(),
  name: z.string().trim().min(2).max(150).optional(), brand: z.string().trim().min(1).max(100).optional(), model: z.string().trim().min(1).max(100).optional(),
  serialNumber: z.string().trim().toUpperCase().max(150).optional(), notes: z.string().max(4000).optional(),
}).strict();
export type MachineInput = z.infer<typeof machineSchema>;
export type MachineCommand = z.infer<typeof commandSchema>;
export type LocationInput = z.infer<typeof locationSchema>;
export type LocationSnapshot = LocationInput & { label: string };
export function isMachineHotel(branch: { branchName: string; concept: string; conceptType?: string | null; conceptRelation?: { code: string } | null }) {
  return isEvaluationExcludedHotel({ ...branch, conceptType: branch.conceptRelation?.code ?? branch.conceptType });
}
export function machineAccess(role: string, permissions: readonly string[]) {
  const branch = ["BRANCH_OWNER", "BRANCH_MANAGER"].includes(role);
  return { view: !branch && permissions.includes("machines.view"), manage: !branch && ["WAREHOUSE_MANAGER", "GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(role) && permissions.includes("machines.manage"),
    scoped: !["GENERAL_MANAGER", "OPERATIONS_MANAGER", "WAREHOUSE_MANAGER"].includes(role) };
}
export function transitionAllowed(machine: { technicalStatus: string; version: number }, expectedVersion: number, openTransfer: boolean, command: string) {
  if (machine.version !== expectedVersion) throw new MachineError("Kayıt değişti. Sayfayı yenileyin.");
  if (machine.technicalStatus === "RETIRED") throw new MachineError("Envanterden çıkarılan makinede işlem yapılamaz.");
  if (command === "START" && openTransfer) throw new MachineError("Makinenin açık transferi var.");
  if (["DELIVER", "CANCEL"].includes(command) && !openTransfer) throw new MachineError("Açık transfer bulunamadı.");
  if (["STATUS", "EDIT"].includes(command) && openTransfer) throw new MachineError("Önce açık transferi tamamlayın veya iptal edin.");
}
