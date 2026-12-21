import { test } from "node:test";
import assert from "node:assert/strict";
import { healthCodes, healthResult, summarizeHealth } from "./health-v4";
import { historicalPortal } from "./health-v4-historical-portal";

test("November portal exclusion normalizes remaining 92 percent without inventing a score", () => {
  const portal = historicalPortal(healthResult("PORTAL", "WAITING_DATA", ""), "2026-11", true);
  assert.equal(portal.score, null);
  assert.equal(portal.exclusionApproved, true);
  const results = healthCodes.map(code => code === "PORTAL" ? portal : healthResult(code, "CALCULATED", "", 70));
  assert.equal(summarizeHealth(results).rawScore, 70);
  assert.equal(summarizeHealth(results).coverage, 100);
  assert.equal(summarizeHealth(results).finalizable, true);
});

test("portal exemption cannot affect official periods or existing assignments", () => {
  const base = healthResult("PORTAL", "WAITING_DATA", "");
  assert.equal(historicalPortal(base, "2027-01", true), base);
  assert.equal(historicalPortal(base, "2026-11"), base);
  const assigned = { ...base, sourceRecordIds: ["assignment"] };
  assert.equal(historicalPortal(assigned, "2026-11", true), assigned);
  const calculated = healthResult("PORTAL", "CALCULATED", "", 40);
  assert.equal(historicalPortal(calculated, "2026-11", true), calculated);
});
