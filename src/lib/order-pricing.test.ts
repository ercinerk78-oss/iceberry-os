import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { orderPriceChangeSchema, priceEditBlockReason, repriceOrderLines } from "./order-pricing";
import { executeOrderPriceChange } from "./order-pricing-service";

const time = "2026-12-04T10:00:00.000Z";
function fixture() {
  const order = { id: "o", status: "SUBMITTED", orderType: "FRANCHISE_SALE", invoiceStatus: "PENDING_MATCH", parasutInvoiceId: null as string | null, invoiceTotal: null as number | null, invoicedAt: null as Date | null, readyToShipAt: null as Date | null, shippedAt: null as Date | null, updatedAt: new Date(time), subtotal: 100, vatTotal: 20, grandTotal: 120, currency: "TRY", items: [{ id: "i", productName: "Ürün", sku: "001", quantity: 10, unitPrice: 10, vatRate: 20, lineSubtotal: 100, lineVat: 20, lineTotal: 120, shippedQuantity: 0, invoicedQuantity: 0, reservedQuantity: 10 }] };
  const calls: { kind: string; data?: unknown }[] = [];
  let linked = false, attempt = false;
  const tx = {
    $queryRaw: async () => { calls.push({ kind: "lock" }); return []; },
    franchiseOrder: {
      findUnique: async () => order,
      update: async ({ data }: { data: { subtotal: number; vatTotal: number; grandTotal: number } }) => { calls.push({ kind: "order", data }); Object.assign(order, data, { updatedAt: new Date("2026-12-04T10:00:01Z") }); return order; },
    },
    franchiseOrderItem: { update: async ({ data }: { data: object }) => { calls.push({ kind: "item", data }); Object.assign(order.items[0], data); } },
    externalInvoice: { findFirst: async () => linked ? { id: "invoice" } : null },
    integrationEvent: { findFirst: async () => attempt ? { id: "event" } : null },
    auditLog: { create: async ({ data }: { data: object }) => { calls.push({ kind: "audit", data }); } },
  };
  return { order, calls, tx: tx as unknown as Prisma.TransactionClient, linkInvoice: () => { linked = true; }, invoiceAttempt: () => { attempt = true; } };
}
const input = () => ({ orderId: "o", expectedUpdatedAt: time, reason: "Teklif fiyatı düzeltildi", items: [{ id: "i", unitPrice: 9, expectedUnitPrice: 10 }] });
const actor = { id: "user", name: "Test Yönetici" };

test("order pricing recalculates mixed VAT and fractional quantities without changing quantities", () => {
  const result = repriceOrderLines([{ id: "a", quantity: 2, unitPrice: 10, vatRate: 20 }, { id: "b", quantity: 1.5, unitPrice: 10, vatRate: 1 }], [{ id: "a", unitPrice: 12.5 }, { id: "b", unitPrice: 8 }]);
  assert.equal(result.subtotal, 37);
  assert.equal(result.vatTotal, 5.12);
  assert.equal(result.grandTotal, 42.12);
  for (const price of [-1, NaN, Infinity, 1000000001]) assert.equal(orderPriceChangeSchema.safeParse({ ...input(), items: [{ id: "i", unitPrice: price, expectedUnitPrice: 10 }] }).success, false);
  assert.equal(orderPriceChangeSchema.safeParse({ ...input(), reason: " " }).success, false);
  assert.equal(orderPriceChangeSchema.safeParse({ ...input(), items: [{ id: "i", unitPrice: 5, quantity: 100 }] }).success, false);
  assert.throws(() => repriceOrderLines([{ id: "i", quantity: 1, unitPrice: 10, vatRate: 20 }], [{ id: "other", unitPrice: 3 }]));
  assert.throws(() => repriceOrderLines([{ id: "i", quantity: 1, unitPrice: 10, vatRate: 20 }], [{ id: "i", unitPrice: 3 }, { id: "i", unitPrice: 3 }]));
});

test("saved order prices update atomically scoped fields with history, not catalog or stock", async () => {
  const f = fixture();
  const result = await executeOrderPriceChange(f.tx, input(), actor);
  assert.equal(f.calls[0].kind, "lock");
  assert.equal(result.grandTotal, 108);
  assert.equal(f.order.items[0].quantity, 10);
  assert.equal(f.order.items[0].reservedQuantity, 10);
  const itemData = f.calls.find(call => call.kind === "item")!.data;
  assert.deepEqual(Object.keys(itemData as object).sort(), ["unitPrice", "lineSubtotal", "lineVat", "lineTotal"].sort());
  const log = f.calls.find(call => call.kind === "audit")!.data as { oldValue: string; newValue: string; userId: string };
  assert.equal(JSON.parse(log.oldValue).grandTotal, 120);
  assert.equal(JSON.parse(log.newValue).grandTotal, 108);
  assert.equal(log.userId, actor.id);
  await assert.rejects(executeOrderPriceChange(f.tx, input(), actor), /başka bir işlemle/);
  assert.equal(f.calls.filter(call => call.kind === "audit").length, 1);
  f.order.updatedAt = new Date(time);
  await assert.rejects(executeOrderPriceChange(f.tx, input(), actor), /fiyatları başka bir işlemle/);
});

test("no-op changes do not create an audit entry or rewrite totals", async () => {
  const f = fixture();
  assert.equal((await executeOrderPriceChange(f.tx, { ...input(), items: [{ id: "i", unitPrice: 10, expectedUnitPrice: 10 }] }, actor)).changed, false);
  assert.deepEqual(f.calls.map(call => call.kind), ["lock"]);
});

test("invoice records, invoice attempts, shipments and ready approval block price edits", async () => {
  for (const mutate of [
    (f: ReturnType<typeof fixture>) => { f.order.parasutInvoiceId = "100"; },
    (f: ReturnType<typeof fixture>) => { f.order.invoiceTotal = 0; },
    (f: ReturnType<typeof fixture>) => { f.order.invoiceStatus = "CREATED"; },
    (f: ReturnType<typeof fixture>) => { f.order.items[0].invoicedQuantity = 1; },
    (f: ReturnType<typeof fixture>) => { f.order.items[0].shippedQuantity = 1; },
    (f: ReturnType<typeof fixture>) => { f.order.readyToShipAt = new Date(); },
    (f: ReturnType<typeof fixture>) => { f.order.status = "CANCELLED"; },
    (f: ReturnType<typeof fixture>) => { f.order.status = "DRAFT"; },
    (f: ReturnType<typeof fixture>) => f.linkInvoice(),
    (f: ReturnType<typeof fixture>) => f.invoiceAttempt(),
  ]) {
    const f = fixture(); mutate(f);
    await assert.rejects(executeOrderPriceChange(f.tx, input(), actor));
    assert.equal(f.calls.filter(call => call.kind !== "lock").length, 0);
  }
  const f = fixture(); f.order.orderType = "EXTERNAL_SALE";
  assert.equal(priceEditBlockReason(f.order), null);
  f.order.orderType = "INTERNAL_TRANSFER";
  assert.ok(priceEditBlockReason(f.order));
});

test("order pricing action authorizes on server and only displays a preview before explicit save", () => {
  const source = readFileSync(new URL("../app/orders/admin/price-actions.ts", import.meta.url), "utf8");
  assert.ok(source.indexOf('requirePermission("order_admin")') < source.indexOf("await changeOrderPrices"));
  const view = readFileSync(new URL("../components/orders/order-price-editor.tsx", import.meta.url), "utf8");
  assert.match(view, /Değişiklikleri İncele/);
  assert.match(view, /Onayla ve Fiyatları Kaydet/);
  assert.match(view, /expectedUpdatedAt: version/);
});
