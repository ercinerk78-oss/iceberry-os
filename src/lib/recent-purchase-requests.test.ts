import assert from "node:assert/strict";
import test from "node:test";
import { recentPurchaseRequestWhere, recentPurchaseOrderWhere, mergeRecentPurchases, type RecentPurchaseRequest } from "./recent-purchase-requests";
import { readFileSync } from "node:fs";

test("duplicate warning covers exactly the last ten days across warehouses and suppliers", () => {
  const now = new Date("2026-11-26T10:00:00Z");
  const where = recentPurchaseRequestWhere(["p1", "p2", "p1"], now);
  assert.deepEqual(where.productId.in, ["p1", "p2"]);
  assert.equal(where.purchaseRequest.createdAt.gte.toISOString(), "2026-11-16T10:00:00.000Z");
  assert.equal(where.purchaseRequest.createdAt.lte, now);
  assert.deepEqual(where.purchaseRequest.status.notIn, ["CANCELLED", "REJECTED"]);
  assert.equal("warehouseId" in where.purchaseRequest, false);
  assert.equal("supplierId" in where.purchaseRequest, false);
});

test("ten-day warning remains stable at month and year boundaries", () => {
  const where = recentPurchaseRequestWhere(["p"], new Date("2027-01-01T00:00:00Z"));
  assert.equal(where.purchaseRequest.createdAt.gte.toISOString(), "2026-12-22T00:00:00.000Z");
});

test("orders use the same inclusive ten-day window and exclude cancelled or rejected records", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const where = recentPurchaseOrderWhere(["p", "p"], now);
  assert.deepEqual(where.productId.in, ["p"]);
  assert.equal(where.purchaseOrder.createdAt.gte.toISOString(), "2026-12-22T00:00:00.000Z");
  assert.equal(where.purchaseOrder.createdAt.lte, now);
  assert.deepEqual(where.purchaseOrder.status.notIn, ["CANCELLED", "REJECTED"]);
});

test("converted requests appear once per product while unrelated orders and requests remain", () => {
  const row: RecentPurchaseRequest = { id: "r", kind: "REQUEST", status: "CONVERTED", productId: "p", requestNumber: "PR", createdAt: "2026-12-20", warehouseName: "Merkez", quantity: 5, unit: "Adet" };
  const order = { ...row, id: "o", kind: "ORDER" as const, sourceRequestId: "r", createdAt: "2026-12-21" };
  const result = mergeRecentPurchases([row, { ...row, productId: "other" }], [order, { ...order, id: "direct", sourceRequestId: null }]);
  assert.equal(result.length, 3);
  assert.equal(result.filter(item => item.kind === "REQUEST" && item.productId === "p").length, 0);
  assert.equal(result[0].kind, "ORDER");
});

test("drafts exclude themselves and history inspection stays available for closed records", () => {
  const action = readFileSync("src/app/procurement/actions.ts", "utf8").split("export async function getRecentPurchaseRequests")[1].split("const refreshPaths")[0];
  assert.match(action, /requireAnyPermission\(\["warehouse", "procurement"\]\)/);
  assert.match(action, /purchaseRequestId: \{ not: excluded \}/);
  assert.match(action, /sourceRequestId: \{ not: excluded \}/);
  const page = readFileSync("src/app/procurement/requests/page.tsx", "utf8");
  assert.match(page, /skip: \(page - 1\) \* 50/);
  assert.match(page, /productName: \{ contains: params.q/);
  assert.match(page, /sku: \{ contains: params.q/);
  const detail = readFileSync("src/app/warehouse/purchase-requests/[id]/page.tsx", "utf8");
  assert.match(detail, /request.items.map\(item => <tr/);
  assert.match(detail, /approvedQuantity/);
});
