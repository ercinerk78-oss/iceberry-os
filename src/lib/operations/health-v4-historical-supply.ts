import type { ManualHealthInputs } from "./health-v4-manual";
import { HEALTH_SUPPLY_TARGET, supplyForHistoricalTrial, supplyHealth, type HealthCriterionResult } from "./health-v4";

export function assertHistoricalSupplyPeriod(month: string, input: ManualHealthInputs["historicalSupply"]) {
  if (input && month !== "2026-11") throw new Error("Manuel merkez alımı yalnızca Kasım 2026 denemesinde kullanılabilir.");
}

export function historicalManualSupply(base: HealthCriterionResult, month: string, input: ManualHealthInputs["historicalSupply"]) {
  if (month !== "2026-11" || !input) return base;
  const raw = base.rawInputSnapshot;
  const result = supplyHealth({
    netRevenue: typeof raw.netRevenue === "string" || typeof raw.netRevenue === "number" ? raw.netRevenue : null,
    netPurchases: input.grossPurchases, expectedRatio: HEALTH_SUPPLY_TARGET,
    activeDays: typeof raw.activeDays === "number" ? raw.activeDays : null,
    sourceRecordIds: [], issues: [],
  });
  result.method = "4.1-supply-bimonthly-gross-27-shadow";
  const weighted = supplyForHistoricalTrial(result, true);
  Object.assign(weighted.rawInputSnapshot, { source: "PARASUT_MANUAL_NOVEMBER_2026", taxBasis: "VAT_INCLUDED", manualOverride: true, confirmed: input.confirmed });
  if (weighted.dataStatus === "CALCULATED") weighted.message = "Kasım 2026 denemesi: Paraşüt'ten doğrulanan manuel KDV dahil alım kullanıldı. Otomatik sevkiyat toplamının yerine geçer; stoklar ve resmî dönemler değişmez.";
  return weighted;
}
