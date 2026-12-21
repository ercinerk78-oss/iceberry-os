import type { HealthCriterionResult } from "./health-v4";

export function historicalPortal(base: HealthCriterionResult, month: string, excluded?: true): HealthCriterionResult {
  if (!excluded || month !== "2026-11" || base.code !== "PORTAL" || base.dataStatus !== "WAITING_DATA" || base.sourceRecordIds.length) return base;
  return { ...base, dataStatus: "NOT_APPLICABLE", score: null, exclusionApproved: true,
    method: "november-2026-no-portal-audit",
    message: "Kasım testinde değerlendirme dışı: portal denetimi yapılmadı. Toplam puan portal hariç, kalan %92 ağırlık üzerinden hesaplanır.",
    rawInputSnapshot: { ...base.rawInputSnapshot, exclusionReason: "NO_PORTAL_AUDIT", confirmed: true, evaluationMonth: month } };
}
