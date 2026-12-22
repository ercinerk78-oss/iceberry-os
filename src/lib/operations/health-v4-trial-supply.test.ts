import test from "node:test";
import assert from "node:assert/strict";
import { healthCodes, healthResult, summarizeHealth, supplyHealth, supplyForHistoricalTrial } from "./health-v4";

function supply(purchases: number | null, issues: string[] = []) {
  const result = supplyHealth({ netRevenue: 100000, netPurchases: purchases, expectedRatio: 27, activeDays: 100, sourceRecordIds: ["shipment"], issues });
  result.method = "4.1-supply-bimonthly-gross-27-shadow";
  return result;
}
test("only historical trial includes verified supply with its existing eight percent weight", () => {
  const shadow = supply(13500);
  const trial = supplyForHistoricalTrial(shadow, true);
  assert.equal(trial.score, 20);
  assert.equal(trial.dataStatus, "CALCULATED");
  assert.equal(shadow.score, null);
  assert.equal(supplyForHistoricalTrial(shadow, false), shadow);
  const results = healthCodes.map(code => code === "SUPPLY" ? trial : healthResult(code, "CALCULATED", "fixture", 100));
  assert.equal(summarizeHealth(results).rawScore, 93.6);
  assert.equal(summarizeHealth(results).coverage, 100);
  assert.equal(supplyForHistoricalTrial(supply(27000), true).score, 100);
});
test("missing purchases, source issues and insufficient activity cannot create trial points", () => {
  for (const result of [supply(null), supply(27000, ["Teslim doğrulanmadı"]), supplyHealth({ netRevenue: 100000, netPurchases: 27000, expectedRatio: 27, activeDays: null, sourceRecordIds: [], issues: [] })]) {
    assert.equal(supplyForHistoricalTrial(result, true).score, null);
  }
});
