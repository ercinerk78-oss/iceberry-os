import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { buildComplianceRow, compliancePeriod, loadSupplyComplianceReport } from "./supply-compliance-report";
const period = compliancePeriod("2026-09", new Date("2026-12-01T09:00:00Z"));
const branch = { id: "b", branchName: "Şube", city: "Antalya" };
const revenues = [{ id: "r1", month: 9, grossRevenue: 400000, currency: "TRY" }, { id: "r2", month: 10, grossRevenue: 600000, currency: "TRY" }];
const deliveries = [{ id: "d", quantity: 5, orderedQuantity: 10, lineSubtotal: 540000, currency: "TRY" }];
test("branch comparison uses actual partial delivery gross value and exactly 27 percent", () => {
  const row = buildComplianceRow(branch, revenues, deliveries, [], period);
  assert.equal(row.grossRevenue, "1000000.00");
  assert.equal(row.grossPurchases, "270000.00");
  assert.equal(row.expectedAmount, "270000.00");
  assert.equal(row.actualRatio, "27.00");
  assert.equal(row.status, "SUFFICIENT");
  assert.equal(row.shortfall, "0.00");
});
test("completed returns reduce purchases and identify shortfall", () => {
  const row = buildComplianceRow(branch, revenues, deliveries, [{ ...deliveries[0], id: "return", quantity: 1 }], period);
  assert.equal(row.grossPurchases, "216000.00");
  assert.equal(row.actualRatio, "21.60");
  assert.equal(row.coverage, "80.00");
  assert.equal(row.shortfall, "54000.00");
  assert.equal(row.status, "BELOW_TARGET");
});
test("missing revenues, duplicates, currencies and zero revenue never produce a false ratio", () => {
  for (const data of [revenues.slice(0, 1), [revenues[0], revenues[0]], revenues.map(row => ({ ...row, grossRevenue: 0 })), [revenues[0], { ...revenues[1], currency: "EUR" }]]) {
    const row = buildComplianceRow(branch, data, deliveries, [], period);
    assert.equal(row.actualRatio, null);
    assert.equal(row.status, "MISSING_DATA");
  }
});
test("unverified absence of deliveries is not silently zero; ongoing periods are not violations", () => {
  const missing = buildComplianceRow(branch, revenues, [], [], period);
  assert.equal(missing.grossPurchases, null);
  assert.equal(missing.actualRatio, null);
  const current = compliancePeriod("2026-09", new Date("2026-10-01T09:00:00Z"));
  const row = buildComplianceRow(branch, revenues, deliveries, [], current);
  assert.equal(row.status, "IN_PROGRESS");
  assert.equal(row.actualRatio, null);
});
test("loader scopes every source and reads gross totals without writing alerts or stock", async () => {
  let calls = 0;
  const tx = {
    branch: { findMany: async ({ where }: { where: Prisma.BranchWhereInput }) => { assert.deepEqual(where.id, { in: ["b"] }); calls++; return [branch]; } },
    branchRevenueRecord: { findMany: async ({ where }: { where: Prisma.BranchRevenueRecordWhereInput }) => { assert.deepEqual(where.branchId, { in: ["b"] }); assert.deepEqual(where.status, { in: ["APPROVED", "LOCKED"] }); assert.deepEqual(where.month, { in: [9, 10] }); calls++; return revenues.map(row => ({ ...row, branchId: "b" })); } },
    shipment: { findMany: async ({ where, select }: { where: Prisma.ShipmentWhereInput; select: Prisma.ShipmentSelect }) => {
      assert.equal(where.status, "DELIVERED"); assert.deepEqual((where.order as Prisma.FranchiseOrderWhereInput).branchId, { in: ["b"] });
      assert.equal((where.deliveredAt as Prisma.DateTimeFilter).gte?.toString(), period.start.toString());
      assert.ok(select.items); calls++;
      return [{ id: "s", order: { branchId: "b", currency: "TRY" }, items: [{ id: "d", deliveredQuantity: 5, shippedQuantity: 5, orderItem: { quantity: 10, lineTotal: 540000 } }] }];
    } },
    returnRequest: { findMany: async ({ where }: { where: Prisma.ReturnRequestWhereInput }) => { assert.equal(where.status, "COMPLETED"); assert.deepEqual((where.order as Prisma.FranchiseOrderWhereInput).branchId, { in: ["b"] }); calls++; return []; } },
  } as unknown as Prisma.TransactionClient;
  const result = await loadSupplyComplianceReport(tx, "2026-09", ["b"], "", new Date("2026-12-01T09:00:00Z"));
  assert.equal(result.rows[0].actualRatio, "27.00");
  assert.equal(calls, 4);
});
