import { test } from "node:test";
import assert from "node:assert/strict";
import { rankMainHealth } from "./main-health-ranking";
const row = (id: string, branchId: string, score: number | null, date: string) => ({ id, branchId, score, calculatedAt: new Date(date), branch: { branchName: branchId } });
test("main health sorts latest and annual separately without overweighting repeated refreshes", () => {
  const data = [row("1", "a", 10, "2026-11-01"), row("2", "a", 100, "2026-11-10"), row("3", "a", 40, "2026-12-10"), row("4", "b", 65, "2026-12-10")];
  assert.deepEqual(rankMainHealth(data, 2026, "latest").map(item => item.branchId), ["b", "a"]);
  const annual = rankMainHealth(data, 2026, "annual");
  assert.equal(annual[0].branchId, "a");
  assert.equal(annual[0].annualScore, 70);
  assert.equal(annual[0].annualPeriodCount, 2);
  assert.equal(data.length, 4);
});
test("main ranking uses Istanbul year boundaries and does not invent missing annual values", () => {
  const data = [row("1", "a", 0, "2026-12-31T22:00:00Z"), row("2", "b", null, "2027-01-02")];
  assert.equal(rankMainHealth(data, 2027, "annual")[0].annualScore, 0);
  assert.ok(rankMainHealth(data, 2026, "annual").every(item => item.annualScore === null));
});
