import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { readFileSync } from "node:fs";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { createGoodsReceipt } from "./procurement-service";
import { releaseOrder, shipOrder } from "./order-service";
import { executeOrderApproval } from "./order-approval";
import { executeOrderPreparation, executeOrderQueue } from "./order-preparation";
import { increaseStock, reserveStock, setPhysicalStock, shipReservedStock } from "./stock-service";

type Row = Record<string, unknown>;
function apply(row: Row, data: Row) {
  for (const [key, value] of Object.entries(data)) {
    if (key === "activities") continue;
    if (value && typeof value === "object" && "increment" in value) row[key] = Number(row[key] ?? 0) + Number(value.increment);
    else if (value && typeof value === "object" && "decrement" in value) row[key] = Number(row[key] ?? 0) - Number(value.decrement);
    else if (value !== undefined) row[key] = value;
  }
}

// Models transaction-held row/advisory locks; this is not a PostgreSQL integration test.
function fixture() {
  const locks = new Map<string, Promise<void>>();
  const stock = { id: "s", quantity: 20, reservedQuantity: 10, availableQuantity: 10, averageCost: 2 };
  const item = { id: "i", productId: "p", productName: "Test", quantity: 10, preparedQuantity: 10, pickedQuantity: 10, missingQuantity: 0, shippedQuantity: 0, reservedQuantity: 10, unit: "Adet", lineSubtotal: 100 };
  const order = { id: "o", orderNumber: "IB-TEST", warehouseId: "w", branchId: "b", status: "READY", readyToShipAt: new Date(), pickingStartedAt: null, invoiceStatus: "CREATED", currency: "TRY", orderType: "FRANCHISE_SALE", items: [item] };
  const purchaseItem = { id: "pi", productId: "p", orderedQuantity: 10, receivedQuantity: 0, remainingQuantity: 10, unit: "Adet", unitPrice: new Prisma.Decimal(2) };
  const purchase = { id: "po", orderNumber: "PO-TEST", warehouseId: "w", supplierId: "supplier", status: "APPROVED", currency: "TRY", invoiceStatus: "PENDING", closedAt: null, items: [purchaseItem] };
  const receipts = new Map<string, Row>();
  const movements: Row[] = [];
  const backorders: Row[] = [];
  let itemWrites = 0;
  let shipmentWrites = 0;
  async function run<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const held = new Map<string, () => void>();
    const tx = {
      $queryRaw: async (sql: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => {
        const statement = Array.isArray(sql) ? (sql as unknown as TemplateStringsArray).join("?") : (sql as Prisma.Sql).sql;
        const parameters = Array.isArray(sql) ? values : (sql as Prisma.Sql).values;
        const key = statement.includes('FROM "FranchiseOrder"') ? `order:${String(parameters[0])}` : `${statement}:${String(parameters[0])}`;
        if (!held.has(key)) {
          const previous = locks.get(key) ?? Promise.resolve();
          let release!: () => void;
          locks.set(key, new Promise<void>(resolve => { release = resolve; }));
          await previous;
          held.set(key, release);
        }
        return [];
      },
      franchiseOrder: {
        findUnique: async () => ({ ...order, items: order.items.map(line => ({ ...line })) }),
        update: async ({ data }: { data: Row }) => { apply(order, data); return { ...order }; },
      },
      franchiseOrderItem: { update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const line = order.items.find(value => value.id === where.id);
        assert.ok(line); itemWrites++; apply(line, data); return line;
      } },
      warehouseStock: {
        findUnique: async () => ({ ...stock }),
        update: async ({ data }: { data: Row }) => { apply(stock, data); return { ...stock }; },
        upsert: async ({ update }: { update: Row }) => { apply(stock, update); return { ...stock }; },
      },
      product: { findUniqueOrThrow: async () => ({ currency: "TRY" }) },
      stockMovement: { create: async ({ data }: { data: Row }) => { movements.push(data); return data; } },
      shipment: { upsert: async () => { shipmentWrites++; return { id: "shipment" }; } },
      shortageSubstitution: { findMany: async () => [] },
      shipmentItem: { findFirst: async () => null, create: async () => ({ id: "si" }) },
      shipmentBackorder: { findUnique: async ({ where }: { where: { franchiseOrderItemId: string } }) => backorders.find(row => row.franchiseOrderItemId === where.franchiseOrderItemId) ?? null, updateMany: async () => ({ count: 0 }), upsert: async ({ create }: { create: Row }) => { backorders.push(create); return create; } },
      purchaseOrder: {
        findUnique: async () => ({ ...purchase, items: purchase.items.map(line => ({ ...line })), goodsReceipts: [...receipts.values()], externalInvoices: [] }),
        update: async ({ data }: { data: Row }) => { apply(purchase, data); return { ...purchase }; },
      },
      purchaseOrderItem: { update: async ({ data }: { data: Row }) => { apply(purchaseItem, data); return purchaseItem; } },
      purchaseApproval: { create: async () => ({ id: "approval" }) },
      goodsReceipt: {
        findUnique: async ({ where }: { where: { id: string } }) => receipts.get(where.id) ?? null,
        create: async ({ data }: { data: Row & { items: { create: Row[] } } }) => {
          assert.ok(!receipts.has(String(data.id)));
          const receipt = { ...data, receivedById: data.receivedById ?? null, items: data.items.create.map((line, index) => ({ ...line, id: `ri-${index}` })) };
          receipts.set(String(data.id), receipt); return receipt;
        },
      },
    } as unknown as Prisma.TransactionClient;
    try { return await fn(tx); } finally { for (const release of [...held.values()].reverse()) release(); }
  }
  return { run, stock, item, order, purchase, purchaseItem, receipts, movements, backorders, itemWrites: () => itemWrites, shipmentWrites: () => shipmentWrites };
}

const submissionId = "38b3627f-83f0-4e3c-9d99-25d3125aac92";
function mockTransactions(t: TestContext, f: ReturnType<typeof fixture>) {
  const original = prisma.$transaction;
  // Prisma exposes virtual method descriptors; Node's mock.method cannot replace them.
  Object.defineProperty(prisma, "$transaction", { configurable: true, writable: true,
    value: (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) => f.run(fn) });
  t.after(() => { Object.defineProperty(prisma, "$transaction", { configurable: true, writable: true, value: original }); });
}
function receiptInput(accepted = 10, expected = 10, id = submissionId) {
  return { submissionId: id, purchaseOrderId: "po", items: [{ productId: "p", expectedQuantity: expected, receivedQuantity: accepted, acceptedQuantity: accepted, damagedQuantity: 0 }] };
}

test("parallel and retried goods receipt submissions create one receipt and one physical stock entry", async t => {
  const f = fixture();
  mockTransactions(t, f);
  const results = await Promise.all([createGoodsReceipt(receiptInput(12), "user"), createGoodsReceipt(receiptInput(12), "user")]);
  assert.equal(results[0].id, results[1].id);
  assert.equal(f.receipts.size, 1);
  assert.equal(f.stock.quantity, 32);
  assert.equal(f.movements.length, 1);
  await createGoodsReceipt(receiptInput(12), "user");
  assert.equal(f.stock.quantity, 32);
  await assert.rejects(createGoodsReceipt(receiptInput(11), "user"), /farklı bilgilerle/);
  await assert.rejects(createGoodsReceipt(receiptInput(12), "other-user"), /farklı bilgilerle/);
  assert.equal(f.movements.length, 1);
});

test("partial receipt can be retried, and a fresh delivery can accept the actual remaining amount", async t => {
  const f = fixture();
  mockTransactions(t, f);
  await createGoodsReceipt(receiptInput(8), "user");
  await createGoodsReceipt(receiptInput(8), "user");
  assert.equal(f.stock.quantity, 28);
  assert.equal(f.purchaseItem.remainingQuantity, 2);
  await createGoodsReceipt(receiptInput(2, 2, "bc658100-ed0b-4185-b404-430d53d73f9f"), "user");
  assert.equal(f.stock.quantity, 30);
  assert.equal(f.purchase.status, "RECEIVED");
  assert.equal(f.receipts.size, 2);
});

test("simultaneous approvals reserve once without reducing physical stock", async () => {
  const f = fixture(); f.order.status = "SUBMITTED"; f.stock.reservedQuantity = 0; f.stock.availableQuantity = 20;
  await Promise.all([f.run(tx => executeOrderApproval(tx, "o")), f.run(tx => executeOrderApproval(tx, "o"))]);
  assert.equal(f.stock.quantity, 20);
  assert.equal(f.stock.reservedQuantity, 10);
  assert.equal(f.movements.length, 1);
});

test("simultaneous shipment confirmations decrease stock exactly once", async t => {
  const f = fixture();
  mockTransactions(t, f);
  await Promise.all([shipOrder("o"), shipOrder("o")]);
  assert.equal(f.order.status, "SHIPPED");
  assert.equal(f.stock.quantity, 10);
  assert.equal(f.stock.reservedQuantity, 0);
  assert.equal(f.stock.availableQuantity, 10);
  assert.equal(f.movements.filter(row => row.movementType === "SHIPMENT_OUT").length, 1);
  assert.equal(f.shipmentWrites(), 1);
  await assert.rejects(f.run(tx => executeOrderPreparation(tx, "o", [{ id: "i", preparedQuantity: 1, missingQuantity: 9 }])));
  assert.equal(f.item.preparedQuantity, 10);
});

test("partial shipment retains the outstanding reservation and cannot ship the same quantity twice", async t => {
  const f = fixture(); f.item.preparedQuantity = 8; f.item.missingQuantity = 2;
  mockTransactions(t, f);
  const results = await Promise.allSettled([shipOrder("o"), shipOrder("o")]);
  assert.equal(results.filter(row => row.status === "fulfilled").length, 1);
  assert.equal(f.order.status, "BACKORDER_PENDING");
  assert.equal(f.stock.quantity, 12);
  assert.equal(f.stock.reservedQuantity, 2);
  assert.equal(f.item.shippedQuantity, 8);
  assert.equal(f.backorders[0].outstandingQuantity, 2);
  assert.equal(f.movements.length, 1);
});

test("a concurrent preparation change invalidates shipping approval before stock can leave", async t => {
  const f = fixture(); mockTransactions(t, f);
  const results = await Promise.allSettled([
    f.run(tx => executeOrderPreparation(tx, "o", [{ id: "i", preparedQuantity: 8, missingQuantity: 2 }])),
    shipOrder("o"),
  ]);
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].status, "rejected");
  assert.equal(f.order.readyToShipAt, null);
  assert.equal(f.stock.quantity, 20);
  assert.equal(f.movements.length, 0);
});

test("shipment and cancellation serialize without double release or negative stock", async t => {
  const f = fixture();
  mockTransactions(t, f);
  await Promise.allSettled([shipOrder("o"), releaseOrder("o", "CANCELLED")]);
  assert.equal(f.stock.reservedQuantity, 0);
  assert.ok(f.stock.quantity >= 0);
  assert.equal(f.stock.availableQuantity, f.stock.quantity);
  assert.ok(f.movements.length <= 1);
});

test("preparation rejects foreign, duplicate, negative and excessive quantities before any write", async () => {
  for (const lines of [
    [{ id: "foreign", preparedQuantity: 1, missingQuantity: 0 }],
    [{ id: "i", preparedQuantity: -1, missingQuantity: 0 }],
    [{ id: "i", preparedQuantity: 11, missingQuantity: 0 }],
    [{ id: "i", preparedQuantity: 10, missingQuantity: 1 }],
    [{ id: "i", preparedQuantity: Number.NaN, missingQuantity: 0 }],
    [{ id: "i", preparedQuantity: 1, missingQuantity: 0 }, { id: "i", preparedQuantity: 1, missingQuantity: 0 }],
  ]) {
    const f = fixture();
    await assert.rejects(f.run(tx => executeOrderPreparation(tx, "o", lines)));
    assert.equal(f.itemWrites(), 0);
    assert.equal(f.order.status, "READY");
  }
  const f = fixture();
  await f.run(tx => executeOrderPreparation(tx, "o", [{ id: "i", preparedQuantity: 8, missingQuantity: 2 }]));
  assert.equal(f.order.readyToShipAt, null);
  assert.equal(f.stock.quantity, 20);
});

test("late warehouse queue and preparation requests cannot reopen a shipped order", async () => {
  const f = fixture(); f.order.status = "SHIPPED";
  await f.run(tx => executeOrderQueue(tx, "o"));
  assert.equal(f.order.status, "SHIPPED");
  await assert.rejects(f.run(tx => executeOrderPreparation(tx, "o", [{ id: "i", preparedQuantity: 1, missingQuantity: 0 }])));
  assert.equal(f.itemWrites(), 0);
});

test("non-finite stock writes are rejected before acquiring a stock lock", async () => {
  const tx = { $queryRaw: async () => { throw new Error("Unexpected database call"); } } as unknown as Prisma.TransactionClient;
  for (const quantity of [Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(increaseStock(tx, { warehouseId: "w", productId: "p", quantity, movementType: "PURCHASE_RECEIPT" }), /sıfırdan büyük/);
    await assert.rejects(reserveStock(tx, { warehouseId: "w", productId: "p", quantity }), /sıfırdan büyük/);
    await assert.rejects(shipReservedStock(tx, { warehouseId: "w", productId: "p", quantity }), /sıfırdan büyük/);
    await assert.rejects(setPhysicalStock(tx, { warehouseId: "w", productId: "p", quantity }), /geçerli/);
  }
});

test("all picking mutations take the shipment order lock before reading quantities", () => {
  const source = readFileSync(new URL("./order-service.ts", import.meta.url), "utf8");
  for (const name of ["scanOrderBarcode", "overrideOrderPickingItem", "confirmWarehouseControl"]) {
    const start = source.indexOf(`export async function ${name}(`);
    const end = source.indexOf("\nexport async function ", start + 1);
    const body = source.slice(start, end < 0 ? undefined : end);
    const lock = body.indexOf("await lockOrder(");
    assert.ok(lock >= 0 && lock < body.indexOf("await tx.franchiseOrder"), name);
  }
});
