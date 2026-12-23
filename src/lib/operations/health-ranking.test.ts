import { test } from "node:test";
import assert from "node:assert/strict";
import { rankBranchHealth, type HealthRankingSnapshot } from "./health-ranking";

const branches = [{ id: "a", branchName: "Afyon" }, { id: "g", branchName: "Güzeloba" }, { id: "b", branchName: "Boş" }];
const snapshot = (branchId: string, evaluationMonth: string, score: number | null, revision = 1): HealthRankingSnapshot => ({ branchId, evaluationMonth, score, revision, coverage: score == null ? 0 : 100, status: "DRAFT", updatedAt: "2027-12-01" });
test("latest and annual rankings use different scores and keep missing values last", () => {
  const data = [snapshot("a", "2027-01", 100), snapshot("a", "2027-03", 40), snapshot("g", "2027-01", 60), snapshot("g", "2027-03", 65)];
  assert.deepEqual(rankBranchHealth(branches, data, 2027, "latest").map(row => row.id), ["g", "a", "b"]);
  const annual = rankBranchHealth(branches, data, 2027, "annual");
  assert.deepEqual(annual.map(row => row.id), ["a", "g", "b"]);
  assert.equal(annual[0].annualScore, 70);
  assert.equal(annual[0].periodCount, 2);
  assert.equal(annual[2].annualScore, null);
});
test("revisions count once, zero is valid and missing latest never falls back to an older score", () => {
  const data = [snapshot("a", "2027-01", 100), snapshot("a", "2027-01", 0, 2), snapshot("a", "2027-03", null)];
  const row = rankBranchHealth(branches, data, 2027, "latest").find(row => row.id === "a")!;
  assert.equal(row.latestScore, null);
  assert.equal(row.annualScore, 0);
  assert.equal(row.periodCount, 1);
});
test("trial records, other years, invalid coverage and unscoped branches cannot contaminate official ranking", () => {
  const trial = { ...snapshot("a", "2026-11", 52.34), status: "TEST_DRAFT" };
  const data = [trial, { ...snapshot("a", "2027-01", 100), status: "TEST_DRAFT" }, { ...snapshot("g", "2027-01", 100), coverage: 79 }, snapshot("outside", "2027-01", 100)];
  assert.equal(rankBranchHealth(branches, data, 2026, "latest")[0].latestScore, 52.34);
  assert.ok(rankBranchHealth(branches, data, 2027, "annual").every(row => row.annualScore === null));
});
