import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { knownShortageQuantity, sameSubstitutionCustomer, shortageSubstitutionSchema, substitutionShippedQuantity } from "./shortage-substitution";
import { executeCreateSubstitution, lockShipmentSubstitutionOrders, settleShipmentSubstitutions } from "./shortage-substitution-service";
import { upsertShipmentBackorder } from "./backorders";

const actor = { id: "user", name: "Yönetici" };
const input = () => ({ sourceOrderId: "old", sourceItemId: "ruby", replacementItemId: "milk", replacementQuantity: 10, note: "Rubby yerine sütlü çikolata" });
function fixture() {
  const calls: { kind: string; data?: unknown }[] = [];
  const sourceOrder = { id: "old", orderNumber: "IB-OLD", warehouseId: "w", status: "BACKORDER_PENDING", orderType: "FRANCHISE_SALE", branchId: "branch", salesCustomerId: null as string | null };
  const targetOrder = { ...sourceOrder, id: "new", orderNumber: "IB-NEW", status: "READY" };
  const backorder = { id: "b", status: "OPEN", outstandingQuantity: 1, fulfilledQuantity: 0 };
  const source = { id: "ruby", orderId: "old", productId: "ruby-product", productName: "Rubby", sku: "001", quantity: 1, preparedQuantity: 0, reservedQuantity: 0, shippedQuantity: 0, manualShortShipment: true, manualMissingQuantity: 1, unit: "Adet", shortShipmentResolvedAt: null as Date | null, order: sourceOrder, shipmentBackorders: [backorder] };
  const replacement = { id: "milk", orderId: "new", productId: "milk-product", productName: "Sütlü Şişe Çikolata", sku: "002", quantity: 10, shippedQuantity: 0, returnedQuantity: 0, unit: "Adet", order: targetOrder };
  const plan = { id: "plan", status: "WAITING", sourceQuantity: 1, replacementQuantity: 10, createdById: actor.id, sourceItem: source, replacementItem: replacement };
  const stock = { id: "s", quantity: 5, reservedQuantity: 1, availableQuantity: 4 };
  let proof = 0, used = false, race = false, planReads = 0;
  const tx = {
    $queryRaw: async (data: unknown) => { calls.push({ kind: "lock", data }); return []; },
    franchiseOrder: { findUnique: async () => sourceOrder, findUniqueOrThrow: async () => ({ ...targetOrder, items: [replacement] }) },
    franchiseOrderItem: {
      findFirst: async () => source,
      findUnique: async () => replacement,
      findUniqueOrThrow: async () => replacement,
      update: async ({ data }: { data: { shortShipmentResolvedAt: Date } }) => { calls.push({ kind: "source-update", data }); Object.assign(source, data); },
    },
    shipmentBackorder: { updateMany: async ({ data }: { data: { fulfilledQuantity: { increment: number }; status: string; outstandingQuantity: number } }) => { calls.push({ kind: "backorder-update", data }); backorder.status = data.status; backorder.outstandingQuantity = data.outstandingQuantity; backorder.fulfilledQuantity += data.fulfilledQuantity.increment; return { count: 1 }; } },
    shortageSubstitution: {
      findFirst: async () => used ? plan : null,
      findUniqueOrThrow: async () => plan,
      findMany: async ({ where }: { where: { status: string | { in: string[] }; replacementItem?: { orderId: string }; sourceItem?: { orderId: string } } }) => { planReads++; if (!(typeof where.status === "string" ? where.status === plan.status : where.status.in.includes(plan.status)) || (where.replacementItem && where.replacementItem.orderId !== replacement.orderId) || (where.sourceItem && where.sourceItem.orderId !== source.orderId)) return []; return [{ id: plan.id, createdById: actor.id, sourceItem: { ...source, orderId: race && planReads > 1 ? "unexpected-source" : sourceOrder.id } }]; },
      create: async ({ data }: { data: object }) => { calls.push({ kind: "plan-create", data }); return plan; },
      update: async ({ data }: { data: object }) => { calls.push({ kind: "plan-update", data }); Object.assign(plan, data); return plan; },
    },
    shipmentItem: { aggregate: async () => ({ _sum: { shippedQuantity: proof } }) },
    warehouseStock: { findUnique: async () => stock, update: async ({ data }: { data: { reservedQuantity: { decrement: number }; availableQuantity: { increment: number } } }) => { calls.push({ kind: "stock-update", data }); stock.reservedQuantity -= data.reservedQuantity.decrement; stock.availableQuantity += data.availableQuantity.increment; return stock; } },
    stockMovement: { create: async ({ data }: { data: object }) => { calls.push({ kind: "movement", data }); return data; } },
    orderActivity: { create: async ({ data }: { data: object }) => { calls.push({ kind: "activity", data }); } },
    auditLog: { create: async ({ data }: { data: object }) => { calls.push({ kind: "audit", data }); } },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, source, sourceOrder, targetOrder, replacement, backorder, plan, stock, calls, proof: (value: number) => { proof = value; }, used: () => { used = true; }, race: () => { race = true; } };
}

test("muadil validates exact customer, positive amounts and uses only verified shipped quantity", () => {
  const branch = { orderType: "FRANCHISE_SALE", branchId: "b", salesCustomerId: null };
  assert.equal(sameSubstitutionCustomer(branch, { ...branch }), true);
  assert.equal(sameSubstitutionCustomer(branch, { ...branch, branchId: "other" }), false);
  assert.equal(sameSubstitutionCustomer({ ...branch, branchId: null }, { ...branch, branchId: null }), false);
  assert.equal(sameSubstitutionCustomer(branch, { orderType: "EXTERNAL_SALE", branchId: null, salesCustomerId: "b" }), false);
  const retail = { orderType: "EXTERNAL_SALE", branchId: null, salesCustomerId: "r" };
  assert.equal(sameSubstitutionCustomer(retail, { ...retail }), true);
  assert.equal(sameSubstitutionCustomer(retail, { ...retail, salesCustomerId: "other" }), false);
  for (const quantity of [-1, 0, Infinity, NaN]) assert.equal(shortageSubstitutionSchema.safeParse({ ...input(), replacementQuantity: quantity }).success, false);
  assert.equal(substitutionShippedQuantity({ shippedQuantity: 10, returnedQuantity: 1 }, 10), 9);
  assert.equal(substitutionShippedQuantity({ shippedQuantity: 10, returnedQuantity: 0 }, 0), 0);
  assert.equal(substitutionShippedQuantity({ shippedQuantity: NaN, returnedQuantity: 0 }, 10), 0);
  assert.equal(knownShortageQuantity({ manualMissingQuantity: 5, shipmentBackorders: [{ status: "PARTIALLY_FULFILLED", outstandingQuantity: 2 }] }), 2);
});

test("linking an unshipped replacement keeps the original debt open and creates both timelines", async () => {
  const f = fixture();
  await executeCreateSubstitution(f.tx, input(), actor);
  assert.equal(f.plan.status, "WAITING");
  assert.equal(f.source.shortShipmentResolvedAt, null);
  assert.equal(f.backorder.outstandingQuantity, 1);
  assert.equal(f.calls.filter(call => call.kind === "activity").length, 2);
  assert.equal(f.calls.some(call => call.kind === "source-update"), false);
});

test("cross-customer, same-product, cancelled, draft and duplicate links cannot claim stock", async () => {
  for (const modify of [
    (f: ReturnType<typeof fixture>) => { f.targetOrder.branchId = "other"; },
    (f: ReturnType<typeof fixture>) => { f.replacement.productId = f.source.productId; },
    (f: ReturnType<typeof fixture>) => { f.targetOrder.status = "CANCELLED"; },
    (f: ReturnType<typeof fixture>) => { f.targetOrder.status = "DRAFT"; },
    (f: ReturnType<typeof fixture>) => { f.replacement.quantity = 9; },
    (f: ReturnType<typeof fixture>) => f.used(),
  ]) {
    const f = fixture(); modify(f);
    await assert.rejects(executeCreateSubstitution(f.tx, input(), actor));
    assert.ok(f.calls.every(call => call.kind === "lock"));
  }
});

test("packed or partial replacements never close the original debt", async () => {
  for (const [shipped, proof, returned] of [[0, 0, 0], [9, 9, 0], [10, 0, 0], [10, 10, 1]]) {
    const f = fixture(); f.replacement.shippedQuantity = shipped; f.replacement.returnedQuantity = returned; f.proof(proof);
    await settleShipmentSubstitutions(f.tx, "new", actor.id);
    assert.equal(f.plan.status, "WAITING");
    assert.equal(f.backorder.outstandingQuantity, 1);
    assert.equal(f.calls.length, 0);
  }
});

test("real replacement shipment closes one original debt once without rewriting stock or invoice quantities", async () => {
  const f = fixture(); f.replacement.shippedQuantity = 10; f.proof(10);
  await settleShipmentSubstitutions(f.tx, "new", actor.id);
  assert.equal(f.plan.status, "COMPLETED");
  assert.equal(f.backorder.outstandingQuantity, 0);
  assert.equal(f.backorder.fulfilledQuantity, 1);
  assert.equal(f.source.shippedQuantity, 0);
  assert.equal(f.source.quantity, 1);
  assert.equal(f.replacement.shippedQuantity, 10);
  assert.deepEqual(Object.keys(f.calls.find(call => call.kind === "source-update")!.data as object).sort(), ["shortShipmentResolvedAt", "shortShipmentResolvedBy"].sort());
  const count = f.calls.length;
  await settleShipmentSubstitutions(f.tx, "new", actor.id);
  assert.equal(f.calls.length, count);
});

test("an already shipped replacement is verified immediately when the link is created", async () => {
  const f = fixture(); f.replacement.shippedQuantity = 10; f.proof(10);
  await executeCreateSubstitution(f.tx, input(), actor);
  assert.equal(f.plan.status, "COMPLETED");
  assert.equal(f.backorder.outstandingQuantity, 0);
  assert.equal(f.source.shippedQuantity, 0);
});

test("replacement completion releases only the original reservation, never the original physical stock", async () => {
  const f = fixture(); f.source.reservedQuantity = 1; f.replacement.shippedQuantity = 10; f.proof(10);
  await lockShipmentSubstitutionOrders(f.tx, "new");
  await settleShipmentSubstitutions(f.tx, "new", actor.id);
  assert.equal(f.stock.quantity, 5);
  assert.equal(f.stock.reservedQuantity, 0);
  assert.equal(f.stock.availableQuantity, 5);
  assert.equal(f.source.reservedQuantity, 0);
  assert.equal(f.source.shippedQuantity, 0);
  assert.equal(f.replacement.shippedQuantity, 10);
  const movement = f.calls.find(call => call.kind === "movement")!.data as { direction: string; movementType: string };
  assert.equal(movement.direction, "RELEASE");
  assert.equal(movement.movementType, "RESERVATION_RELEASE");
});

test("the original product cannot be shipped again after replacement completion", async () => {
  for (const status of ["WAITING", "COMPLETED"]) {
    const f = fixture(); f.plan.status = status; f.source.preparedQuantity = 1;
    await assert.rejects(lockShipmentSubstitutionOrders(f.tx, "old"), /asıl ürün tekrar sevk edilemez/);
    assert.ok(f.calls.every(call => call.kind === "lock"));
  }
});

test("a mismatched old reservation stops completion before changing either debt or stock", async () => {
  const f = fixture(); f.source.reservedQuantity = 1; f.stock.reservedQuantity = 0; f.replacement.shippedQuantity = 10; f.proof(10);
  await assert.rejects(settleShipmentSubstitutions(f.tx, "new", actor.id), /depo rezervasyonu/);
  assert.equal(f.plan.status, "WAITING");
  assert.equal(f.backorder.outstandingQuantity, 1);
  assert.equal(f.source.shortShipmentResolvedAt, null);
  assert.ok(f.calls.every(call => call.kind === "lock"));
});

test("shipping other lines later never reopens a debt completed by a replacement", async () => {
  const writes: { type: string; data: unknown }[] = [];
  const tx = { shipmentBackorder: {
    findUnique: async () => ({ status: "FULFILLED", fulfilledQuantity: 1 }),
    updateMany: async (data: unknown) => { writes.push({ type: "close", data }); return { count: 0 }; },
    upsert: async (data: unknown) => { writes.push({ type: "reopen", data }); return {}; },
  } } as unknown as Prisma.TransactionClient;
  await upsertShipmentBackorder(tx, { orderId: "old", orderItemId: "ruby", productId: "ruby-product", orderedQuantity: 1, shippedQuantity: 0, unit: "Adet" });
  assert.equal(writes.some(write => write.type === "reopen"), false);
});

test("shipment locks source and replacement orders consistently and rejects a changed link set before stock writes", async () => {
  const f = fixture();
  await lockShipmentSubstitutionOrders(f.tx, "new");
  const sql = f.calls[0].data as Prisma.Sql;
  assert.match(sql.sql, /ORDER BY id FOR UPDATE/);
  assert.deepEqual(sql.values, ["new", "old"]);
  const raced = fixture(); raced.race();
  await assert.rejects(lockShipmentSubstitutionOrders(raced.tx, "new"), /eş zamanlı değişti/);
});

test("actions are authorized and stock settlement happens inside the existing shipment transaction", () => {
  const actions = readFileSync(new URL("../app/orders/admin/substitution-actions.ts", import.meta.url), "utf8");
  assert.ok(actions.indexOf('await requireCentralOrderMutationPermission()') >= 0 && actions.indexOf('await requireCentralOrderMutationPermission()') < actions.indexOf("await createShortageSubstitution"));
  const stock = readFileSync(new URL("./order-service.ts", import.meta.url), "utf8").split("export async function shipOrder(")[1];
  assert.ok(stock.indexOf("await lockShipmentSubstitutionOrders") < stock.indexOf("await shipReservedStock"));
  assert.ok(stock.indexOf("await tx.shipmentItem.create") < stock.indexOf("await settleShipmentSubstitutions"));
  const service = readFileSync(new URL("./shortage-substitution-service.ts", import.meta.url), "utf8");
  assert.doesNotMatch(service, /shipReservedStock|increaseStock|setPhysicalStock|createSalesInvoice|unitPrice:/);
});
