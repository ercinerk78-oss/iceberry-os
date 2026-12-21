import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { assertHistoricalSupplyPeriod, historicalManualSupply } from "./health-v4-historical-supply";
import { manualHealthSchema } from "./health-v4-manual";
import { healthResult } from "./health-v4";

const input = { grossPurchases: 17487.67, confirmed: true as const };
const base = healthResult("SUPPLY", "WAITING_VERIFICATION", "Bekleniyor", null, { netRevenue: "490590", netPurchases: "100000", activeDays: 294, issues: ["Teslimat bulunamadı"] });

test("November manual purchases replace automatic purchases without double counting", () => {
  const result = historicalManualSupply(base, "2026-11", input);
  assert.equal(result.dataStatus, "CALCULATED");
  assert.equal(result.rawInputSnapshot.netPurchases, "17487.67");
  assert.equal(Number(result.rawInputSnapshot.expectedAmount), 132459.30);
  assert.equal(result.rawInputSnapshot.source, "PARASUT_MANUAL_NOVEMBER_2026");
  assert.equal(result.rawInputSnapshot.taxBasis, "VAT_INCLUDED");
  assert.ok(result.score !== null);
  assert.equal(base.rawInputSnapshot.netPurchases, "100000");
  assert.deepEqual(result.sourceRecordIds, []);
});

test("manual supply cannot affect official periods and removal restores automatic source", () => {
  assert.doesNotThrow(() => assertHistoricalSupplyPeriod("2026-11", input));
  for (const month of ["2026-12", "2027-01", "2027-03"]) {
    assert.throws(() => assertHistoricalSupplyPeriod(month, input));
    assert.equal(historicalManualSupply(base, month, input), base);
  }
  assert.equal(historicalManualSupply(base, "2026-11", undefined), base);
});

test("manual amount needs confirmation and valid revenue/activity without invented scores", () => {
  for (const grossPurchases of [-1, NaN, Infinity, 1e13]) assert.equal(manualHealthSchema.safeParse({ historicalSupply: { ...input, grossPurchases } }).success, false);
  assert.equal(manualHealthSchema.safeParse({ historicalSupply: { ...input, confirmed: false } }).success, false);
  assert.equal(manualHealthSchema.safeParse({ historicalSupply: { ...input, grossPurchases: 0 } }).success, true);
  for (const patch of [{ netRevenue: null }, { netRevenue: "0" }, { activeDays: null }, { activeDays: 20 }]) {
    assert.equal(historicalManualSupply({ ...base, rawInputSnapshot: { ...base.rawInputSnapshot, ...patch } }, "2026-11", input).score, null);
  }
});

test("save and reload use the same trial override; only snapshots and audit history are written", () => {
  const draft = readFileSync("src/lib/operations/health-v4-draft.ts", "utf8");
  const helper = readFileSync("src/lib/operations/health-v4-historical-supply.ts", "utf8");
  assert.match(draft, /assertHistoricalSupplyPeriod\(month, submitted.historicalSupply\)/);
  assert.match(draft, /historicalManualSupply\(row, month, inputs.historicalSupply\)/);
  assert.match(draft, /historicalManualSupply\(current.automaticSupply, month, parsed.historicalSupply\)/);
  assert.doesNotMatch(helper, /prisma|\.create\(|\.update\(/);
});
