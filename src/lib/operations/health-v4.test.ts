import assert from "node:assert/strict";
import test from "node:test";
import { defaultHealthWeights, healthCodes, healthMonth, healthResult, portalHealth, revenueHealth, royaltyHealth, summarizeHealth, supplyHealth, supplyTestScore, type RoyaltyHealthInput } from "./health-v4";
import { confirmedCentralPurchases, confirmedNetRevenue, supplyWindow } from "./health-v4-supply";
import { healthPreviewScope } from "./health-v4-access";

const asOf = new Date("2026-12-01T00:00:00+03:00");
test("all 100 and all zero criteria produce exactly 100 and zero", () => {
  for (const score of [100, 0]) {
    const results = healthCodes.map(code => healthResult(code, "CALCULATED", "", score));
    const summary = summarizeHealth(results);
    assert.equal(summary.rawScore, score); assert.equal(summary.finalizable, true);
    assert.equal(summary.coverage, 100);
  }
  assert.equal(Object.values(defaultHealthWeights).reduce((a, b) => a + b), 100);
});
test("missing data is never zero, 80 percent threshold is respected, N/A needs approval", () => {
  const all = healthCodes.map(code => healthResult(code, "CALCULATED", "", 80));
  const missing = all.map(row => row.code === "PHYSICAL_AUDIT" ? healthResult(row.code, "WAITING_DATA", "") : row);
  assert.equal(summarizeHealth(missing).rawScore, 80); assert.equal(summarizeHealth(missing).finalizable, false);
  const tooLittle = missing.map(row => row.code === "GOOGLE" ? healthResult(row.code, "WAITING_DATA", "") : row);
  assert.equal(summarizeHealth(tooLittle).rawScore, null);
  const noDelivery = all.map(row => row.code === "DELIVERY" ? { ...healthResult(row.code, "NOT_APPLICABLE", ""), exclusionApproved: true } : row);
  assert.equal(summarizeHealth(noDelivery).finalizable, true); assert.equal(summarizeHealth(noDelivery).rawScore, 80);
  noDelivery.find(row => row.code === "DELIVERY")!.exclusionApproved = false;
  assert.equal(summarizeHealth(noDelivery).finalizable, false);
});
test("invalid weights, duplicate criteria and out of range scores are rejected", () => {
  assert.throws(() => summarizeHealth([], { ...defaultHealthWeights, GOOGLE: 11 }));
  assert.throws(() => summarizeHealth([healthResult("REVENUE", "CALCULATED", "", 100), healthResult("REVENUE", "CALCULATED", "", 100)]));
  assert.throws(() => summarizeHealth([healthResult("REVENUE", "CALCULATED", "", 101)]));
});
test("critical verified food safety changes risk but not numeric score", () => {
  const summary = summarizeHealth(healthCodes.map(code => healthResult(code, "CALCULATED", "", 100)), defaultHealthWeights, true);
  assert.equal(summary.rawScore, 100); assert.equal(summary.risk, "Kritik");
});
test("revenue uses approved monthly source values, missing target is not zero", () => {
  const row = { id: "r", grossRevenue: 720000, targetRevenue: 800000, currency: "TRY" };
  assert.equal(revenueHealth([row]).score, 90);
  assert.equal(revenueHealth([{ ...row, grossRevenue: 900000 }]).score, 100);
  for (const targetRevenue of [null, 0, -1]) assert.equal(revenueHealth([{ ...row, targetRevenue }]).score, null);
  assert.equal(revenueHealth([]).dataStatus, "WAITING_DATA");
  assert.equal(revenueHealth([row, row]).dataStatus, "WAITING_VERIFICATION");
});
const payment = (id: string, amount: number, date: string) => ({ id, allocatedAmount: amount, currency: "TRY", allocationDate: new Date(date), payment: { id: `p-${id}`, branchId: "b", paymentDate: new Date(date), approvedAt: new Date(date), status: "FULLY_APPLIED", currency: "TRY" } });
function royalty(): RoyaltyHealthInput {
  return { id: "royalty", branchId: "b", dueDate: new Date("2026-11-15T23:59:59+03:00"), totalAmount: "30000", currency: "TRY", status: "PARTIALLY_PAID", approvedAt: new Date("2026-11-01T00:00:00+03:00"), paymentAllocations: [payment("a", 24000, "2026-11-10"), payment("b", 6000, "2026-11-20")] };
}
test("royalty scores 86 for 80 percent timely and 100 percent total collection", () => {
  const row = royalty();
  assert.equal(royaltyHealth([row], asOf).score, 86);
  assert.equal(royaltyHealth([{ ...row, paymentAllocations: [payment("a", 30000, "2026-11-10")] }], asOf).score, 100);
  assert.equal(royaltyHealth([{ ...row, paymentAllocations: [payment("a", 30000, "2026-11-20")] }], asOf).score, 30);
  assert.equal(royaltyHealth([{ ...row, paymentAllocations: [] }], asOf).score, 0);
});
test("royalty caps overpayments, ignores void or future payments and deduplicates allocations", () => {
  const row = royalty();
  const p = payment("a", 30000, "2026-11-10");
  assert.equal(royaltyHealth([{ ...row, paymentAllocations: [p, p, payment("extra", 99999, "2026-11-12")] }], asOf).score, 100);
  const voided = { ...p, payment: { ...p.payment, status: "CANCELLED" } };
  assert.equal(royaltyHealth([{ ...row, paymentAllocations: [voided, payment("future", 30000, "2026-12-05")] }], asOf).score, 0);
  assert.equal(royaltyHealth([{ ...row, dueDate: new Date("2026-12-15") }], asOf).score, null);
  assert.equal(royaltyHealth([row, row], asOf).score, null);
  assert.equal(royaltyHealth([{ ...row, status: "CALCULATED" }], asOf).score, null);
});
test("royalty mismatch needs verification and financial warnings use open royalty only", () => {
  const row = royalty();
  row.paymentAllocations[0].payment.branchId = "other";
  assert.equal(royaltyHealth([row], asOf).dataStatus, "WAITING_VERIFICATION");
  const overdue = { ...royalty(), paymentAllocations: [], dueDate: new Date("2026-10-01") };
  assert.match(royaltyHealth([overdue], asOf).message, /30 günü/);
  assert.match(royaltyHealth([{ ...overdue, dueDate: new Date("2026-11-10") }], asOf).message, /15 günü/);
});
test("portal quality 90 and timely completion 75 produces 87, without quality fallback is versioned", () => {
  const assignments = Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, status: "COMPLETED", dueAt: new Date("2026-11-15"), audit: { id: `d${i}`, status: "COMPLETED", submittedAt: new Date(i < 3 ? "2026-11-14" : "2026-11-16"), reviewedAt: new Date("2026-11-20"), completedAt: new Date("2026-11-20"), maximumScore: 100, percentageScore: 90 } }));
  assert.equal(portalHealth(assignments, asOf).score, 87);
  const fallback = portalHealth(assignments.map(item => ({ ...item, audit: { ...item.audit, maximumScore: 0 } })), asOf);
  assert.equal(fallback.score, 75); assert.match(fallback.method, /timely-only/);
  assert.equal(portalHealth([], asOf).score, null);
  assert.equal(portalHealth(assignments.map(item => ({ ...item, audit: { ...item.audit, status: "SUBMITTED" } })), asOf).score, 0);
  assert.equal(portalHealth(assignments.map(item => ({ ...item, dueAt: new Date("2026-12-05") })), asOf).score, null);
});
test("supply thresholds and test mode never affect health without verified data", () => {
  for (const [coverage, score] of [[110, 100], [100, 100], [99.99, 85], [90, 85], [89.99, 65], [80, 65], [79.99, 35], [65, 35], [64.99, 20], [60, 20], [45, 20], [44.99, 0], [0, 0]]) assert.equal(supplyTestScore(coverage), score);
  const input = { netRevenue: "3000000", netPurchases: "600000", expectedRatio: 25, activeDays: 90, sourceRecordIds: ["r", "s"], issues: [] };
  const result = supplyHealth(input);
  assert.equal(result.score, null); assert.equal(result.rawInputSnapshot.testScore, 65);
  assert.equal(result.rawInputSnapshot.expectedAmount, "750000"); assert.equal(result.rawInputSnapshot.shortfall, "150000");
  assert.equal(result.dataStatus, "WAITING_VERIFICATION");
  assert.equal(supplyHealth({ ...input, expectedRatio: null }).rawInputSnapshot.testScore, undefined);
  assert.equal(supplyHealth({ ...input, activeDays: 29 }).dataStatus, "WAITING_DATA");
  assert.equal(supplyHealth({ ...input, netPurchases: null }).score, null);
});
test("delivered prices are VAT exclusive, returns subtracted and unverified zero is not penalized", () => {
  const row = { id: "line", quantity: 60, orderedQuantity: 100, lineSubtotal: 1000, currency: "TRY" };
  assert.equal(confirmedCentralPurchases([row], [{ ...row, id: "return", quantity: 10 }], "TRY").amount!.toString(), "500");
  assert.equal(confirmedCentralPurchases([], [], "TRY").amount, null);
  assert.equal(confirmedCentralPurchases([row, row], [], "TRY").amount, null);
  assert.equal(confirmedCentralPurchases([{ ...row, currency: "EUR" }], [], "TRY").amount, null);
});
test("90-day coverage does not prorate monthly net sales or double count daily and monthly records", () => {
  const start = new Date("2026-09-02T00:00:00+03:00"), end = new Date("2026-12-01T00:00:00+03:00");
  const monthly = [9, 10, 11].map(month => ({ id: `m${month}`, periodType: "MONTHLY", year: 2026, month, periodStart: new Date(Date.UTC(2026, month - 1, 1)), netRevenue: 100, currency: "TRY" }));
  assert.equal(confirmedNetRevenue(monthly, start, end, "TRY").amount, null);
  const daily = Array.from({ length: 29 }, (_, index) => ({ id: `d${index}`, periodType: "DAILY", year: 2026, month: 9, periodStart: new Date(start.getTime() + index * 86400000), netRevenue: 10, currency: "TRY" }));
  const redundant = { ...daily[0], id: "redundant", month: 10, periodStart: new Date("2026-10-10T00:00:00+03:00"), netRevenue: 999 };
  assert.equal(confirmedNetRevenue([...monthly, ...daily, redundant], start, end, "TRY").amount!.toString(), "490");
  assert.equal(confirmedNetRevenue([...monthly, ...daily, daily[0]], start, end, "TRY").amount, null);
  assert.equal(confirmedNetRevenue(monthly.map(row => ({ ...row, netRevenue: null })), start, end, "TRY").amount, null);
});
test("health month validates dates and uses Istanbul boundaries, new branch age is explicit", () => {
  const month = healthMonth("2026-11", asOf);
  assert.equal(month.start.toISOString(), "2026-10-31T21:00:00.000Z");
  assert.equal(month.end.toISOString(), "2026-11-30T21:00:00.000Z");
  const lateEvaluation = healthMonth("2026-11", new Date("2026-12-10T12:00:00+03:00"));
  assert.equal(lateEvaluation.activityEnd.toISOString(), "2026-11-30T21:00:00.000Z");
  assert.equal(lateEvaluation.asOf.toISOString(), "2026-12-10T09:00:00.000Z");
  assert.throws(() => healthMonth("2026-13", asOf));
  assert.throws(() => healthMonth("2027-01", asOf));
  assert.equal(supplyWindow(asOf, new Date("2026-11-01T00:00:00+03:00")).activeDays, 30);
  assert.equal(supplyWindow(asOf, null).activeDays, null);
});
test("branch users cannot see unpublished health financials, central managers are explicitly scoped", () => {
  assert.equal(healthPreviewScope("GENERAL_MANAGER", []), null);
  assert.equal(healthPreviewScope("OPERATIONS_MANAGER", []), null);
  assert.deepEqual(healthPreviewScope("FRANCHISE_MANAGER", ["a", "a", "b"]), ["a", "b"]);
  assert.deepEqual(healthPreviewScope("FRANCHISE_MANAGER", []), []);
  for (const role of ["BRANCH_OWNER", "BRANCH_MANAGER", "WAREHOUSE_MANAGER", "UNKNOWN"]) assert.throws(() => healthPreviewScope(role, ["a"]));
});
