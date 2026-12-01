import test from "node:test";
import assert from "node:assert/strict";
import { calculateManualHealth } from "./health-v4-manual";

test("manual health preserves missing values instead of scoring zero", () => {
  assert.ok(calculateManualHealth({}).every(row => row.score === null && row.dataStatus === "WAITING_DATA"));
  assert.equal(calculateManualHealth({ instagram: { current: 500 } })[4].score, null);
});
test("manual criteria use specified weights and verified zero complaints", () => {
  const rows = calculateManualHealth({
    google: { stars: 4, reviews: 50, target: 100 },
    delivery: [{ name: "A", stars: 5, reviews: 30 }, { name: "B", stars: 1, reviews: 10 }],
    complaints: { light: 0, medium: 0, critical: 0, overdue: 0, confirmed: true },
    social: { planned: 10, actual: 5, quality: 80, engagement: 2, reference: 4, brand: 100 },
  });
  assert.deepEqual(rows.map(row => row.score), [72.5, 75, 100, 65, null]);
});
test("instagram interpolation and small-account denominator", () => {
  for (const [current, expected] of [[95, 0], [100, 50], [102, 75], [105, 100], [110, 100]]) {
    assert.equal(calculateManualHealth({ instagram: { previous: 100, current } })[4].score, expected);
  }
  assert.equal(calculateManualHealth({ instagram: { previous: 0, current: 2 } })[4].score, 75);
});
test("manual values reject invalid or unverified input and cannot forge exclusions", () => {
  for (const input of [
    { google: { stars: 4, reviews: 0, target: 0 } },
    { complaints: { light: 0, medium: 0, critical: 0, overdue: 0, confirmed: false } },
    { instagram: { previous: -1, current: 5 } },
    { delivery: [{ name: "A", stars: 5, reviews: 0 }] },
    { exclusionApproved: true },
  ]) assert.throws(() => calculateManualHealth(input));
  assert.equal(calculateManualHealth({ complaints: { light: 100, medium: 0, critical: 0, overdue: 0, confirmed: true } })[2].score, 0);
});
