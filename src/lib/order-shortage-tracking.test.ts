import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { orderShortageState } from "./order-shortage-tracking";
import { executeShortageCompletion, loadCustomerShortages } from "./order-shortage-tracking-service";

test("red shortage flags follow open obligations, completed history stays visible", () => {
  const item = { quantity: 10, manualShortShipment: true, manualMissingQuantity: 3, shippedQuantity: 7 };
  assert.equal(orderShortageState(item), "open");
  assert.equal(orderShortageState({ ...item, shortShipmentResolvedAt: new Date() }), "completed");
  assert.equal(orderShortageState({ ...item, shipmentBackorders: [{ status: "FULFILLED", outstandingQuantity: 0 }] }), "completed");
  assert.equal(orderShortageState({ ...item, shortShipmentResolvedAt: new Date(), shipmentBackorders: [{ status: "OPEN", outstandingQuantity: 1 }] }), "open");
  assert.equal(orderShortageState({ ...item, shipmentBackorders: [{ status: "CANCELLED", outstandingQuantity: 3 }] }), "cancelled");
  assert.equal(orderShortageState({ ...item, shippedQuantity: 10 }), "completed");
  assert.equal(orderShortageState({ ...item, manualMissingQuantity: 0 }), "none");
});

function fixture(linked: boolean) {
  const calls: { kind: string; data?: object }[] = [];
  const row = { id: "b", status: "PARTIALLY_FULFILLED", outstandingQuantity: 2, fulfilledQuantity: 1 };
  const item = { id: "i", orderId: "o", productName: "Ürün", sku: "001", unit: "Adet", quantity: 10, shippedQuantity: 7, manualShortShipment: true, manualMissingQuantity: 3, shortShipmentResolvedAt: null as Date | null, shipmentBackorders: linked ? [row] : [] };
  const order = { id: "o", status: "SHIPPED" };
  const tx = {
    $queryRaw: async () => { calls.push({ kind: "lock" }); return []; },
    franchiseOrder: { findUnique: async () => order },
    franchiseOrderItem: {
      findFirst: async ({ where }: { where: { id: string; orderId: string } }) => where.id === item.id && where.orderId === item.orderId ? item : null,
      update: async ({ data }: { data: { shortShipmentResolvedAt: Date; shortShipmentResolvedBy: string } }) => { calls.push({ kind: "item", data }); Object.assign(item, data); },
    },
    shipmentBackorder: { updateMany: async ({ data }: { data: { fulfilledQuantity: { increment: number }; outstandingQuantity: number; status: string } }) => { calls.push({ kind: "backorder", data }); row.fulfilledQuantity += data.fulfilledQuantity.increment; row.outstandingQuantity = data.outstandingQuantity; row.status = data.status; return { count: 1 }; } },
    orderActivity: { create: async ({ data }: { data: object }) => { calls.push({ kind: "activity", data }); } },
    auditLog: { create: async ({ data }: { data: object }) => { calls.push({ kind: "audit", data }); } },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, calls, item, order, row };
}

test("completion closes remaining debt once and never changes physical or invoice quantities", async () => {
  for (const linked of [true, false]) {
    const f = fixture(linked);
    assert.equal(await executeShortageCompletion(f.tx, "o", "i", { id: "user", name: "Yönetici" }), true);
    assert.equal(f.item.manualMissingQuantity, 3);
    assert.equal(f.item.manualShortShipment, true);
    assert.equal(f.item.quantity, 10);
    assert.equal(f.item.shippedQuantity, 7);
    const data = f.calls.find(call => call.kind === "item")!.data!;
    assert.deepEqual(Object.keys(data).sort(), ["shortShipmentResolvedAt", "shortShipmentResolvedBy"].sort());
    assert.equal(f.calls.filter(call => call.kind === "activity").length, 1);
    assert.equal(f.calls.filter(call => call.kind === "audit").length, 1);
    if (linked) { assert.equal(f.row.fulfilledQuantity, 3); assert.equal(f.row.outstandingQuantity, 0); }
    assert.equal(await executeShortageCompletion(f.tx, "o", "i", { id: "user", name: "Yönetici" }), false);
    assert.equal(f.calls.filter(call => call.kind === "audit").length, 1);
  }
});

test("completion rejects another order item, draft and cancelled orders", async () => {
  const f = fixture(false);
  await assert.rejects(executeShortageCompletion(f.tx, "o", "another-item", { id: "user", name: "Test" }), /bu siparişe ait değil/);
  for (const status of ["DRAFT", "DRAFT_CANCELLED", "CANCELLED", "REJECTED"]) {
    f.order.status = status;
    await assert.rejects(executeShortageCompletion(f.tx, "o", "i", { id: "user", name: "Test" }));
  }
  assert.ok(f.calls.every(call => call.kind === "lock"));
});

test("customer warnings scope branch and retail separately, exclude current/draft/closed orders and deduplicate flags", async () => {
  const queries: { type: string; input: unknown }[] = [];
  const db = {
    shipmentBackorder: { findMany: async (input: unknown) => { queries.push({ type: "backorder", input }); return [{ id: "b", product: { name: "Ürün", sku: "001" }, outstandingQuantity: 2, unit: "Adet", order: { orderNumber: "OLD" } }]; } },
    franchiseOrderItem: { findMany: async (input: unknown) => { queries.push({ type: "flag", input }); return [{ id: "i", productName: "İkinci", sku: "002", manualMissingQuantity: 1.5, quantity: 10, shippedQuantity: 0, unit: "kg", order: { orderNumber: "OLD2" } }]; } },
  } as unknown as typeof prisma;
  const items = await loadCustomerShortages({ branchId: "branch-a", excludeOrderId: "current" }, db);
  assert.equal(items.length, 2);
  assert.equal(items[0].quantity, 2);
  assert.equal(items[1].quantity, 1.5);
  const json = JSON.stringify(queries);
  assert.match(json, /branch-a/); assert.match(json, /current/); assert.match(json, /DRAFT_CANCELLED/);
  assert.match(json, /PARTIALLY_FULFILLED/); assert.match(json, /shortShipmentResolvedAt/); assert.match(json, /shipmentBackorders.*none/);
  queries.length = 0;
  await loadCustomerShortages({ salesCustomerId: "retail-a" }, db);
  const retail = JSON.stringify(queries);
  assert.match(retail, /EXTERNAL_SALE/); assert.match(retail, /retail-a/);
  assert.doesNotMatch(retail, /branchId/);
  queries.length = 0;
  assert.deepEqual(await loadCustomerShortages({}, db), []);
  assert.deepEqual(await loadCustomerShortages({ branchId: "b", salesCustomerId: "c" }, db), []);
  assert.equal(queries.length, 0);
});

test("shortage actions and warning endpoint authorize before accessing customer data", () => {
  const action = readFileSync(new URL("../app/orders/admin/shortage-actions.ts", import.meta.url), "utf8");
  assert.ok(action.indexOf('await requireCentralOrderMutationPermission()') >= 0 && action.indexOf('await requireCentralOrderMutationPermission()') < action.indexOf("await completeOrderShortage"));
  assert.match(action, /confirmed: z.literal\(true\)/);
  const api = readFileSync(new URL("../app/api/orders/shortages/route.ts", import.meta.url), "utf8");
  assert.ok(api.indexOf("if (!user)") < api.indexOf("await loadCustomerShortages"));
  assert.match(api, /status: 403/); assert.match(api, /private, no-store/);
  const service = readFileSync(new URL("./order-shortage-tracking-service.ts", import.meta.url), "utf8");
  assert.doesNotMatch(service, /shipReservedStock|increaseStock|setPhysicalStock|\.product\.update|createInvoice/);
});
