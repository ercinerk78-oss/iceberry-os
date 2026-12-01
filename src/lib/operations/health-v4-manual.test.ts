import test from "node:test";
import assert from "node:assert/strict";
import { calculateManualHealth, mergeManualFinance } from "./health-v4-manual";

test("manual health preserves missing values instead of scoring zero", () => {
  assert.ok(calculateManualHealth({}).every(row => row.score === null && row.dataStatus === "WAITING_DATA"));
  assert.equal(calculateManualHealth({ instagram: { current: 500 } })[4].score, null);
});

test("manual accounting finance uses only royalty due, on-time and total collections", () => {
  const finance = { amountDue: 10000, paid: 8000, onTime: 6000, maxOverdueDays: 31, confirmed: true as const };
  const row = calculateManualHealth({ finance }).find(item => item.code === "FINANCE")!;
  assert.equal(row.score, 66);
  assert.equal(row.rawInputSnapshot.outstanding, "2000.00");
  assert.equal(row.rawInputSnapshot.source, "MANUAL_ACCOUNTING");
  assert.match(row.message, /30 günü/);
  assert.equal(calculateManualHealth({ finance: { ...finance, paid: 10000, onTime: 10000, maxOverdueDays: 0 } }).find(item => item.code === "FINANCE")!.score, 100);
  assert.equal(calculateManualHealth({ finance: { ...finance, paid: 10000, onTime: 0, maxOverdueDays: 0 } }).find(item => item.code === "FINANCE")!.score, 30);
  assert.equal(calculateManualHealth({ finance: { ...finance, amountDue: 0, paid: 0, onTime: 0, maxOverdueDays: 0 } }).find(item => item.code === "FINANCE")!.score, null);
});
test("manual finance rejects overpayment, inconsistent timing and unconfirmed entries", () => {
  const finance = { amountDue: 100, paid: 80, onTime: 60, maxOverdueDays: 16, confirmed: true };
  for (const patch of [{ paid: 101 }, { onTime: 81 }, { paid: 100 }, { maxOverdueDays: -1 }, { amountDue: -1 }, { confirmed: false }]) assert.throws(() => calculateManualHealth({ finance: { ...finance, ...patch } }));
});
test("users without finance permission cannot overwrite or silently erase manual finance", () => {
  const finance = { amountDue: 100, paid: 80, onTime: 60, maxOverdueDays: 16, confirmed: true as const };
  assert.throws(() => mergeManualFinance({}, { finance }, false));
  assert.deepEqual(mergeManualFinance({ finance }, { instagram: { current: 100 } }, false).finance, finance);
  assert.equal(mergeManualFinance({ finance }, {}, true).finance, undefined);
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
