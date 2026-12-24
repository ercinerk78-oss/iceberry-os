import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Prisma } from "@prisma/client";
import { purchaseUnitPriceSchema, updatePurchaseUnitPriceInTx } from "./purchase-unit-price";

const version = "2026-12-01T00:00:00.000Z";
const input = { itemId: "item", unitPrice: 6.5, version, productVersion: version };
function fixture(status = "RECEIVED", invoices = 0, productPatch = {}) {
  const writes: { model: string; data: Record<string, unknown> }[] = [];
  const item = { id: "item", purchaseOrderId: "order", productId: "product", unit: "Adet", updatedAt: new Date(version),
    orderedQuantity: 50, receivedQuantity: 60, remainingQuantity: 0, unitPrice: new Prisma.Decimal(5), vatRate: new Prisma.Decimal(20), discountRate: new Prisma.Decimal(10),
    purchaseOrder: { id: "order", status, currency: "TRY" }, product: { id: "product", updatedAt: new Date(version), currency: "TRY", unit: "Adet", purchasePrice: 5, ...productPatch } };
  let amounts: Record<string, unknown> = {};
  const db = {
    $queryRaw: async () => [],
    purchaseOrderItem: { findUniqueOrThrow: async () => item, update: async ({ data }: { data: Record<string, unknown> }) => { amounts = data; writes.push({ model: "item", data }); }, findMany: async () => [amounts] },
    externalInvoice: { count: async () => invoices },
    product: { updateMany: async ({ data }: { data: Record<string, unknown> }) => { writes.push({ model: "product", data }); return { count: 1 }; } },
    purchaseOrder: { update: async ({ data }: { data: Record<string, unknown> }) => writes.push({ model: "order", data }) },
    auditLog: { create: async ({ data }: { data: Record<string, unknown> }) => writes.push({ model: "audit", data }) },
  } as unknown as Prisma.TransactionClient;
  return { db, item, writes };
}

test("unit price can change after receipt and closure, preserving quantities, VAT and discount", async () => {
  for (const status of ["DRAFT", "APPROVED", "SENT", "PARTIALLY_RECEIVED", "RECEIVED", "CLOSED"]) {
    const { db, item, writes } = fixture(status);
    assert.equal(await updatePurchaseUnitPriceInTx(db, input, "buyer"), "order");
    const changed = writes.find(row => row.model === "item")!.data;
    assert.equal(String(changed.lineTotal), "351");
    assert.deepEqual(Object.keys(changed).sort(), ["unitPrice", "lineSubtotal", "lineDiscount", "lineVat", "lineTotal"].sort());
    assert.deepEqual(writes.find(row => row.model === "product")!.data, { purchasePrice: 6.5 });
    assert.equal(item.receivedQuantity, 60);
    assert.equal(writes.find(row => row.model === "audit")!.data.userId, "buyer");
  }
});
test("invoices, cancellation, stale versions and mismatched currency or unit stop price writes", async () => {
  for (const [status, invoices, patch, submitted] of [
    ["CANCELLED", 0, {}, input], ["RECEIVED", 1, {}, input],
    ["RECEIVED", 0, { currency: "EUR" }, input], ["RECEIVED", 0, { unit: "Koli" }, input],
    ["RECEIVED", 0, {}, { ...input, version: "2026-11-01T00:00:00.000Z" }],
    ["RECEIVED", 0, {}, { ...input, productVersion: "2026-11-01T00:00:00.000Z" }],
  ] as const) {
    const { db, writes } = fixture(status, invoices, patch);
    await assert.rejects(updatePurchaseUnitPriceInTx(db, submitted, "buyer"));
    assert.equal(writes.length, 0);
  }
});
test("price-only input rejects tampering and action keeps authorization and atomicity", () => {
  for (const patch of [{ unitPrice: -1 }, { unitPrice: NaN }, { unitPrice: Infinity }, { unitPrice: 1e10 }, { vatRate: 1 }, { quantity: 60 }]) assert.equal(purchaseUnitPriceSchema.safeParse({ ...input, ...patch }).success, false);
  const service = readFileSync("src/lib/purchase-unit-price.ts", "utf8");
  assert.doesNotMatch(service, /tx\.(stock|stockMovement|goodsReceipt|stockLot)\./);
  const action = readFileSync("src/app/procurement/actions.ts", "utf8").split("export async function updatePurchaseUnitPriceAction")[1].split("export async function getRecentPurchaseRequests")[0];
  assert.match(action, /requirePermission\("procurement"\)/);
  assert.match(action, /Serializable/);
  assert.match(action, /revalidatePath\("\/warehouse\/stock"\)/);
});
