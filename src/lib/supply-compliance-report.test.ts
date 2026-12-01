import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { buildComplianceRow, compliancePeriod, loadSupplyComplianceReport, resolveSupplyBranchId } from "./supply-compliance-report";
const period = compliancePeriod("2026-09", new Date("2026-12-01T09:00:00Z"));
const branch = { id: "b", branchName: "Şube", city: "Antalya" };
const revenues = [{ id: "r1", month: 9, grossRevenue: 400000, currency: "TRY", status: "APPROVED" }, { id: "r2", month: 10, grossRevenue: 600000, currency: "TRY", status: "LOCKED" }];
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
    branch: { findMany: async ({ where }: { where: Prisma.BranchWhereInput }) => { assert.deepEqual(where.id, { in: ["b"] }); assert.ok(where.AND); calls++; return [branch, { id: "hotel", branchName: "Ambassador Plaza Hotel Şubesi", city: "Antalya" }]; } },
    branchRevenueRecord: { findMany: async ({ where }: { where: Prisma.BranchRevenueRecordWhereInput }) => { assert.deepEqual(where.branchId, { in: ["b"] }); assert.deepEqual(where.status, { in: ["DRAFT", "SUBMITTED", "APPROVED", "LOCKED"] }); assert.deepEqual(where.month, { in: [9, 10] }); calls++; return revenues.map(row => ({ ...row, branchId: "b" })); } },
    franchiseOrder: { findMany: async ({ where }: { where: Prisma.FranchiseOrderWhereInput }) => {
      assert.deepEqual((where.OR as Prisma.FranchiseOrderWhereInput[])[0].branchId, { in: ["b"] }); assert.equal(where.orderType, "FRANCHISE_SALE"); calls++;
      return [{ id: "order", branchId: "b", warehouseId: "w", currency: "TRY", items: [{ productId: "p", quantity: 10, lineTotal: 540000 }] }];
    } },
    stockMovement: { findMany: async ({ where }: { where: Prisma.StockMovementWhereInput }) => {
      assert.equal(where.movementType, "SHIPMENT_OUT"); assert.equal(where.referenceType, "SHIPMENT"); assert.deepEqual(where.referenceId, { in: ["order"] });
      assert.equal((where.occurredAt as Prisma.DateTimeFilter).gte?.toString(), period.start.toString()); calls++;
      return [{ id: "d", referenceId: "order", warehouseId: "w", productId: "p", quantity: 5 }];
    } },
    returnRequest: { findMany: async ({ where }: { where: Prisma.ReturnRequestWhereInput }) => { assert.equal(where.status, "COMPLETED"); assert.ok((where.order as Prisma.FranchiseOrderWhereInput).OR); calls++; return []; } },
  } as unknown as Prisma.TransactionClient;
  const result = await loadSupplyComplianceReport(tx, "2026-09", ["b"], "", new Date("2026-12-01T09:00:00Z"));
  assert.equal(result.rows[0].actualRatio, "27.00");
  assert.equal(result.rows.length, 1);
  assert.equal(calls, 5);
});

test("legacy group orders resolve only with one unambiguous authorized active branch", () => {
  assert.equal(resolveSupplyBranchId({ branchId: "b" }, ["b"]), "b");
  assert.equal(resolveSupplyBranchId({ branchId: null, franchisee: { branches: [{ id: "b" }] } }, ["b"]), "b");
  assert.equal(resolveSupplyBranchId({ branchId: null, franchisee: { branches: [{ id: "b" }, { id: "other" }] } }, ["b"]), null);
  assert.equal(resolveSupplyBranchId({ branchId: "other", franchisee: { branches: [{ id: "b" }] } }, ["b"]), null);
  assert.equal(resolveSupplyBranchId({ branchId: null, franchisee: { branches: [{ id: "other" }] } }, ["b"]), null);
});

test("entered draft revenues are visible but never produce a definitive violation", () => {
  const row = buildComplianceRow(branch, revenues.map(item => ({ ...item, status: "DRAFT" })), [{ ...deliveries[0], quantity: 1 }], [], period);
  assert.equal(row.grossRevenue, "1000000.00");
  assert.equal(row.actualRatio, "5.40");
  assert.equal(row.status, "PROVISIONAL");
  const partial = buildComplianceRow(branch, revenues.slice(0, 1), deliveries, [], period);
  assert.equal(partial.grossRevenue, "400000.00");
  assert.equal(partial.actualRatio, null);
  assert.equal(partial.expectedAmount, null);
});
