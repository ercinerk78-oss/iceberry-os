import test from "node:test";
import assert from "node:assert/strict";
import { healthPeriod, bimonthlyRevenueHealth, supplyHealth, HEALTH_SUPPLY_TARGET } from "./health-v4";
test("November monthly trial is opt-in and cannot become a formal period", () => {
  const now = new Date("2026-12-14T09:00:00Z");
  assert.throws(() => healthPeriod("2026-11", now));
  assert.throws(() => healthPeriod("2026-09", now, true));
  const period = healthPeriod("2026-11", now, true);
  assert.equal(period.trial, true);
  assert.equal(period.historicalTrial, true);
  assert.equal(period.start.toISOString(), "2026-10-31T21:00:00.000Z");
  assert.equal(period.end.toISOString(), "2026-11-30T21:00:00.000Z");
  assert.equal(period.complete, true);
  assert.equal(healthPeriod("2027-01", new Date("2027-03-01"), true).historicalTrial, false);
});
test("fixed two month periods start in 2027 and respect Turkey boundaries", () => {
  const now = new Date("2028-03-01T00:00:00+03:00");
  const period = healthPeriod("2028-01", now);
  assert.equal(period.end.toISOString(), "2028-02-29T21:00:00.000Z");
  assert.equal(period.complete, true);
  assert.equal(healthPeriod("2027-11", now).end.toISOString(), "2027-12-31T21:00:00.000Z");
  for (const value of ["2026-11", "2027-02", "2027-12", "2029-01"]) assert.throws(() => healthPeriod(value, now));
  const trial = healthPeriod("2027-01", new Date("2026-12-01T09:00:00Z"), true);
  assert.equal(trial.trial, true);
  assert.equal(trial.complete, false);
  assert.equal(trial.activityEnd.toISOString(), trial.start.toISOString());
  assert.equal(trial.asOf.toISOString(), "2026-12-01T09:00:00.000Z");
});
test("two month revenue sums targets rather than averaging monthly percentages", () => {
  const rows = [{ id: "a", month: 1, grossRevenue: 100, targetRevenue: 100, currency: "TRY" }, { id: "b", month: 2, grossRevenue: 100, targetRevenue: 300, currency: "TRY" }];
  assert.equal(bimonthlyRevenueHealth(rows, 1).score, 50);
  assert.equal(bimonthlyRevenueHealth(rows.slice(0, 1), 1).score, null);
  assert.equal(bimonthlyRevenueHealth([rows[0], rows[0]], 1).score, null);
});
test("gross central supply target is exactly 27 percent and remains shadow-only", () => {
  const row = supplyHealth({ netRevenue: 1000000, netPurchases: 270000, expectedRatio: HEALTH_SUPPLY_TARGET, activeDays: 100, sourceRecordIds: [], issues: [] });
  assert.equal(row.rawInputSnapshot.expectedAmount, "270000");
  assert.equal(row.rawInputSnapshot.coverage, "100");
  assert.equal(row.rawInputSnapshot.testScore, 100);
  assert.equal(row.score, null);
});
