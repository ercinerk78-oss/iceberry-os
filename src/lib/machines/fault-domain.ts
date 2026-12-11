import { z } from "zod";
import { MachineError } from "./domain";

export const faultStatusLabels = { OPEN: "Açık Arıza / Bakım", WAITING_FOR_SERVICE: "Servis Bekliyor", IN_REPAIR: "Tamirde / Bakımda", REPAIRED: "Onarıldı / Bakım Yapıldı", CLOSED: "Kapatıldı" } as const;
export const severityLabels = { LOW: "Düşük", MEDIUM: "Orta", HIGH: "Yüksek", CRITICAL: "Kritik" } as const;
export const serviceKindLabels = { FAULT: "Arıza", MAINTENANCE: "Planlı Bakım" } as const;
export const outcomeLabels = { REPAIRED: "Onarıldı / Bakım Tamamlandı", UNREPAIRABLE: "Onarılamadı" } as const;
export const activeFaultStatuses = ["OPEN", "WAITING_FOR_SERVICE", "IN_REPAIR"] as const;
const text = z.string().trim().max(4000).optional();
const money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Maliyeti pozitif ve en fazla iki ondalıkla girin.").optional();
export const newFaultSchema = z.object({
  machineId: z.string().min(1).max(100), machineVersion: z.number().int().min(0),
  kind: z.enum(["FAULT", "MAINTENANCE"]), categoryId: z.string().min(1).max(100),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  description: z.string().trim().min(3).max(4000), reportedAt: z.iso.datetime(), stopsOperation: z.boolean(),
}).strict();
export const updateFaultSchema = z.object({
  faultId: z.string().min(1).max(100), version: z.number().int().min(0),
  status: z.enum(["WAITING_FOR_SERVICE", "IN_REPAIR", "REPAIRED", "CLOSED"]), occurredAt: z.iso.datetime(),
  reason: z.string().trim().min(3).max(1000), outcome: z.enum(["REPAIRED", "UNREPAIRABLE"]).optional(),
  workPerformed: text, replacedParts: text, repairNotes: text, serviceProvider: z.string().trim().max(200).optional(),
  repairCost: money, currency: z.enum(["TRY", "EUR", "USD"]).default("TRY"),
}).strict().superRefine((value, ctx) => {
  if (["REPAIRED", "CLOSED"].includes(value.status) && (!value.outcome || !value.workPerformed || !value.serviceProvider))
    ctx.addIssue({ code: "custom", message: "Sonuç, yapılan işlem ve kişi / servis gerekli." });
  if (value.status === "REPAIRED" && value.outcome !== "REPAIRED") ctx.addIssue({ code: "custom", message: "Onarıldı durumu için başarılı onarım seçin." });
});
export const categorySchema = z.object({ id: z.string().max(100).optional(), version: z.number().int().min(0).optional(), name: z.string().trim().min(2).max(100), isActive: z.boolean() }).strict();
export function validateFaultTransition(from: string, to: string) {
  const allowed: Record<string, string[]> = { OPEN: ["WAITING_FOR_SERVICE", "IN_REPAIR", "REPAIRED", "CLOSED"], WAITING_FOR_SERVICE: ["IN_REPAIR", "REPAIRED", "CLOSED"], IN_REPAIR: ["REPAIRED", "CLOSED"], REPAIRED: ["CLOSED"], CLOSED: [] };
  if (!allowed[from]?.includes(to)) throw new MachineError("Arıza / bakım durumu bu aşamaya geçirilemez. Sayfayı yenileyin.");
}
export function technicalStatusAfterService(current: string, remaining: { status: string; stopsOperation: boolean; severity: string }[], resolved?: string) {
  if (current === "RETIRED") return "RETIRED" as const;
  if (remaining.some(f => f.status === "IN_REPAIR")) return "IN_REPAIR" as const;
  if (remaining.some(f => f.stopsOperation || f.severity === "CRITICAL")) return "FAULTY" as const;
  if (resolved === "UNREPAIRABLE") return "OUT_OF_SERVICE" as const;
  if (resolved === "REPAIRED") return "WORKING" as const;
  return current as "WORKING" | "FAULTY" | "IN_REPAIR" | "OUT_OF_SERVICE";
}
export function assertNoFaultConflict(status: string, active: { status: string; stopsOperation: boolean; severity: string }[]) {
  if (status === "RETIRED" && active.length) throw new MachineError("Envanterden çıkarmadan önce açık arıza / bakım kayıtlarını sonuçlandırın.");
  if (status === "WORKING" && active.some(f => f.stopsOperation || f.severity === "CRITICAL" || f.status === "IN_REPAIR"))
    throw new MachineError("Açık arıza / bakım sonuçlandırılmadan makine çalışır yapılamaz.");
}
export function turkishServiceTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const date = new Date(`${value}+03:00`);
  if (Number.isNaN(date.getTime())) return null;
  const roundTrip = new Date(date.getTime() + 3 * 3600000).toISOString().slice(0, value.length);
  if (roundTrip !== value) return null;
  return date.toISOString();
}
export function serviceStatistics(faults: { kind: string; categoryId: string; reportedAt: Date; repairedAt: Date | null; stopsOperation: boolean; status: string }[], now = new Date()) {
  const failures = faults.filter(f => f.kind === "FAULT");
  const yearAgo = new Date(now); yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
  const repeats = new Map<string, number>();
  failures.forEach(f => repeats.set(f.categoryId, (repeats.get(f.categoryId) ?? 0) + 1));
  // Merge overlapping outages so simultaneous faults never double-count time.
  const intervals = faults.filter(f => f.stopsOperation).map(f => [f.reportedAt.getTime(), Math.min(f.repairedAt?.getTime() ?? now.getTime(), now.getTime())]).sort((a, b) => a[0] - b[0]);
  let total = 0, end = 0;
  for (const [start, stop] of intervals) { if (stop > Math.max(start, end)) total += stop - Math.max(start, end); end = Math.max(end, stop); }
  return { total: failures.length, lastYear: failures.filter(f => f.reportedAt >= yearAgo && f.reportedAt <= now).length,
    maintenance: faults.filter(f => f.kind === "MAINTENANCE").length, active: faults.filter(f => (activeFaultStatuses as readonly string[]).includes(f.status)).length,
    repeatCategories: [...repeats].filter(([, count]) => count > 1), downtimeHours: total / 3600000,
    lastRepair: faults.map(f => f.repairedAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null };
}
