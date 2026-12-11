import test from "node:test";
import assert from "node:assert/strict";
import { annualMachineCosts, serviceCostYear, type MachineCostRecord } from "./cost-domain";
const record = (id: string, overrides: Partial<MachineCostRecord> = {}): MachineCostRecord => ({ id, kind: "FAULT", status: "CLOSED", repairCost: "0.10", currency: "TRY", repairedAt: new Date("2026-06-01T10:00:00Z"), closedAt: new Date("2027-01-02T10:00:00Z"), ...overrides });
test("annual costs use completion year, exact decimals and one record only", () => {
  const a = record("a");
  const result = annualMachineCosts([a, a, record("b", { repairCost: "0.20", kind: "MAINTENANCE" })], 2026);
  assert.deepEqual(result.totals, [{ currency: "TRY", repair: "0.10", maintenance: "0.20", total: "0.30" }]);
  assert.equal(result.completed, 2);
  assert.equal(annualMachineCosts([a], 2027).completed, 0);
});
test("currencies stay separate, zero is recorded and null is missing", () => {
  const result = annualMachineCosts([record("a", { repairCost: null }), record("b", { repairCost: "0" }), record("c", { currency: "EUR", repairCost: "100" }), record("d", { status: "IN_REPAIR" })], 2026);
  assert.equal(result.missing, 1); assert.equal(result.completed, 3);
  assert.equal(result.totals.length, 2); assert.equal(result.totals.find(t => t.currency === "TRY")?.total, "0.00");
});
test("Turkey year boundary and unrepairable closure dates are respected", () => {
  assert.equal(serviceCostYear(record("a", { repairedAt: new Date("2026-12-31T21:30:00Z") })), 2027);
  assert.equal(serviceCostYear(record("b", { repairedAt: null })), 2027);
  assert.equal(serviceCostYear(record("c", { repairedAt: null, closedAt: null })), null);
});
