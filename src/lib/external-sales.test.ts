import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { Prisma } from "@prisma/client";
import { salesCustomerSchema, externalInvoiceSummary, isSalesOrder } from "./external-sales";
import { draftRequestSchema } from "./order-draft";
import { saveOrderDraftTransaction } from "./order-draft-service";
import { runDraftListTransaction } from "./order-draft-list-service";
import { ExternalSalesBilling, assertExternalInvoiceMatches } from "./external-sales-invoicing";
import { ParasutClient, parseSalesInvoiceDetails } from "./integrations/parasut/client";
import { prisma } from "./prisma";

const draftId = "30000000-0000-4000-8000-000000000001";
test("external customers do not become franchisees and validate optional identities", () => {
  const customer = salesCustomerSchema.parse({ name: "Test Müşteri", taxNumber: "1234567890", parasutContactId: "100" });
  assert.equal(customer.taxNumber, "1234567890");
  assert.equal(salesCustomerSchema.safeParse({ name: "Test", taxNumber: "wrong" }).success, false);
  assert.equal(salesCustomerSchema.parse({ name: "Test", taxNumber: "", parasutContactId: "" }).taxNumber, null);
  assert.equal(isSalesOrder("EXTERNAL_SALE"), true);
  for (const type of ["SAMPLE", "INTERNAL_TRANSFER", "WAREHOUSE_TRANSFER"]) assert.equal(isSalesOrder(type), false);
});

function draftFixture() {
  type Row = { id: string; orderNumber: string; draftVersion: number; status: string; warehouseId: string; updatedAt: Date; [key: string]: unknown };
  let stored: Row | null = null;
  let lines: { productId: string; quantity: number; unitPrice: number; manualShortShipment: boolean; manualMissingQuantity: number | null }[] = [];
  const tx = {
    $queryRaw: async () => [],
    salesCustomer: { findFirst: async () => ({ id: "c", name: "Test Müşteri", phone: null, email: null, taxNumber: null, taxOffice: null, address: "Test", city: "Antalya", district: "Kepez", parasutContactId: "10" }) },
    warehouse: { findFirst: async () => ({ id: "w" }) }, branch: { findFirst: async () => null }, franchisee: { findFirst: async () => null },
    product: { findMany: async () => [{ id: "p", name: "Test Ürün", sku: "001", unit: "Adet", salePrice: 50, vatRate: 20, currency: "TRY" }] },
    warehouseStock: { findMany: async () => [{ productId: "p", availableQuantity: 100 }] },
    franchiseOrder: {
      findUnique: async () => stored ? { ...stored, items: lines } : null,
      create: async ({ data }: { data: Row & { items: { create: typeof lines } } }) => { lines = data.items.create; stored = { ...data, updatedAt: new Date() }; return stored; },
      update: async ({ data }: { data: Partial<Row> & { draftVersion: { increment: number }; items: { create: typeof lines } } }) => { assert.ok(stored); stored = { ...stored, ...data, draftVersion: stored.draftVersion + data.draftVersion.increment, updatedAt: new Date() } as Row; lines = data.items.create; return stored; },
    },
    orderActivity: { create: async () => ({}) },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, get: () => ({ stored, lines }) };
}

test("external draft editing and submission reuse order service, preserve price, and never write stock", async () => {
  const f = draftFixture();
  const input = draftRequestSchema.parse({ id: draftId, version: 0, command: "save", warehouseId: "w", orderType: "EXTERNAL_SALE", salesCustomerId: "c", invoicePreference: "CREATE_LATER", items: [{ productId: "p", quantity: 3, unitPrice: 40 }] });
  const first = await saveOrderDraftTransaction(f.tx, input, "actor");
  assert.equal(f.get().stored?.orderType, "EXTERNAL_SALE");
  assert.equal(f.get().stored?.branchId, null);
  assert.equal(f.get().stored?.franchiseeId, null);
  assert.equal(f.get().stored?.grandTotal, 144);
  const second = await saveOrderDraftTransaction(f.tx, { ...input, version: first.version, items: [{ ...input.items[0], quantity: 4 }] }, "actor");
  assert.equal(f.get().lines[0].unitPrice, 40);
  await assert.rejects(saveOrderDraftTransaction(f.tx, input, "actor"), /başka bir kullanıcı/);
  const submitted = await runDraftListTransaction(f.tx, { id: input.id, version: second.version, command: "submit" }, "actor");
  assert.equal(submitted.status, "SUBMITTED");
  assert.equal(f.get().lines[0].unitPrice, 40);
  assert.equal(f.get().stored?.salesCustomerId, "c");
  await assert.rejects(saveOrderDraftTransaction(f.tx, { ...input, orderType: "FRANCHISE_SALE" }, "actor"), /türü/);
  await assert.rejects(saveOrderDraftTransaction(f.tx, { ...input, branchId: "b" }, "actor"), /şubeye/);
  await assert.rejects(saveOrderDraftTransaction(f.tx, { ...input, invoicePreference: "NOT_REQUIRED" }, "actor"), /faturasız/);
});

test("billing ignores packed/unshipped goods and invoices only a new shipped delta", () => {
  const item = { id: "i", productId: "p", shippedQuantity: 3, invoicedQuantity: 1, packedQuantity: 10, unitPrice: 20, vatRate: 20 };
  assert.equal(externalInvoiceSummary([item]).grandTotal, 48);
  assert.equal(externalInvoiceSummary([{ ...item, shippedQuantity: 0, invoicedQuantity: 0 }]).lines.length, 0);
  assert.throws(() => externalInvoiceSummary([{ ...item, invoicedQuantity: 4 }]));
  assert.throws(() => externalInvoiceSummary([{ ...item, vatRate: 9100 }]));
});

function billingFixture() {
  const order = { id: "o", orderNumber: "TEST-1", orderType: "EXTERNAL_SALE", branchId: null, franchiseeId: null, status: "BACKORDER_PENDING", customerName: "Test Müşteri", salesCustomerSnapshot: { name: "Test Müşteri", taxNumber: "1234567890", parasutContactId: "10" }, salesCustomer: { parasutContactId: "10" }, currency: "TRY", invoiceTotal: null as Prisma.Decimal | null, items: [{ id: "i", productId: "p", productName: "Test Ürün", sku: "001", unit: "Adet", shippedQuantity: 3, invoicedQuantity: 0, unitPrice: 20, vatRate: 20 }] };
  const event = { id: "e", status: "RECEIVED", requestPayload: null as string | null };
  const invoices = new Map<string, { id: string; orderId: string | null }>();
  let posts = 0; let fail = false; let mismatch = false;
  const db = {
    franchiseOrder: {
      findUnique: async () => order, findUniqueOrThrow: async () => order, findFirst: async () => null,
      update: async ({ data }: { data: { invoiceTotal: Prisma.Decimal } }) => { order.invoiceTotal = data.invoiceTotal; return order; },
    },
    franchiseOrderItem: { update: async ({ data }: { data: { invoicedQuantity: { increment: number } } }) => { order.items[0].invoicedQuantity += data.invoicedQuantity.increment; } },
    integrationEvent: {
      upsert: async () => event,
      updateMany: async ({ where }: { where: { OR: { status: string | { in: string[] } }[] } }) => { const allowed = where.OR.some(clause => typeof clause.status === "object" && clause.status.in.includes(event.status)); if (!allowed) return { count: 0 }; event.status = "PROCESSING"; return { count: 1 }; },
      update: async ({ data }: { data: { status?: string; requestPayload?: string } }) => { if (data.status) event.status = data.status; if (data.requestPayload) event.requestPayload = data.requestPayload; return event; },
    },
    externalProductMapping: { findMany: async () => [{ productId: "p", externalProductId: "20", conversionFactor: 1 }] },
    externalInvoice: {
      findUnique: async ({ where }: { where: { provider_externalInvoiceId: { externalInvoiceId: string } } }) => invoices.get(where.provider_externalInvoiceId.externalInvoiceId) ?? null,
      create: async ({ data }: { data: { externalInvoiceId: string; orderId: string } }) => { if (invoices.has(data.externalInvoiceId)) throw new Error("duplicate"); invoices.set(data.externalInvoiceId, { id: data.externalInvoiceId, orderId: data.orderId }); },
    },
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  const client = {
    isConfigured: () => true,
    getSalesContact: async () => ({ id: "10", attributes: { name: "Test Müşteri", tax_number: "1234567890" } }),
    createSalesInvoice: async (input: { total: number; externalReferenceKey: string }) => { posts++; assert.match(input.externalReferenceKey, /^[a-f0-9-]{36}$/); if (fail) throw new Error("synthetic timeout"); return { id: String(99 + posts), number: "TEST", total: input.total, currency: "TRY" }; },
    getSalesInvoiceDetails: async (id: string) => ({ id, contactId: "10", total: mismatch ? 73 : 72, currency: "TRY", lines: [{ externalProductId: "20", quantity: 3, unitPrice: 20, vatRate: 20 }] }),
  };
  return { service: new ExternalSalesBilling(db as unknown as typeof prisma, client as unknown as ParasutClient), order, event, invoices, posts: () => posts, setFail: (value: boolean) => { fail = value; }, setMismatch: () => { mismatch = true; } };
}

test("invoice retries and partial follow-up shipments never invoice the same units twice", async () => {
  const f = billingFixture();
  await f.service.run("o", "actor");
  assert.equal(f.order.items[0].invoicedQuantity, 3);
  assert.equal(Number(f.order.invoiceTotal), 72);
  await assert.rejects(f.service.run("o", "actor"), /yeni fiili/);
  assert.equal(f.posts(), 1);
  f.order.items[0].shippedQuantity = 5;
  await f.service.run("o", "actor");
  assert.equal(f.posts(), 2);
  assert.equal(f.order.items[0].invoicedQuantity, 5);
  assert.equal(Number(f.order.invoiceTotal), 120);
  await f.service.run("o", "actor", "100");
  assert.equal(f.order.items[0].invoicedQuantity, 5);
});

test("simultaneous invoice commands allow one provider POST", async () => {
  const f = billingFixture();
  const results = await Promise.allSettled([f.service.run("o", "a"), f.service.run("o", "b")]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(f.posts(), 1);
});

test("uncertain provider response blocks a new POST until the actual invoice is matched", async () => {
  const f = billingFixture(); f.setFail(true);
  await assert.rejects(f.service.run("o", "actor"), /belirsiz/);
  assert.equal(f.event.status, "MANUAL_REVIEW");
  await assert.rejects(f.service.run("o", "actor"), /belirsiz/);
  assert.equal(f.posts(), 1);
  f.setFail(false);
  await f.service.run("o", "actor", "100");
  assert.equal(f.order.items[0].invoicedQuantity, 3);
  assert.equal(f.posts(), 1);
});

test("invoice mismatch does not mark units invoiced", async () => {
  const f = billingFixture(); f.setMismatch();
  await assert.rejects(f.service.run("o", "actor", "100"), /eşleşmiyor/);
  assert.equal(f.order.items[0].invoicedQuantity, 0);
  const batch = { referenceKey: draftId, contactId: "10", currency: "TRY", total: 72, lines: [{ itemId: "i", productId: "p", externalProductId: "20", name: "P", sku: "001", unit: "Adet", quantity: 3, unitPrice: 20, vatRate: 20 }] };
  assert.throws(() => assertExternalInvoiceMatches(batch, { id: "1", contactId: "other", currency: "TRY", total: 72, number: null, lines: [] }));
});

test("an older invoice cannot unlock a newer uncertain invoice attempt", async () => {
  const f = billingFixture();
  await f.service.run("o", "actor");
  f.order.items[0].shippedQuantity = 5;
  f.setFail(true);
  await assert.rejects(f.service.run("o", "actor"), /belirsiz/);
  await assert.rejects(f.service.run("o", "actor", "100"), /daha önce işlendi/);
  assert.equal(f.event.status, "MANUAL_REVIEW");
  await assert.rejects(f.service.run("o", "actor"));
  assert.equal(f.posts(), 2);
  assert.equal(f.order.items[0].invoicedQuantity, 3);
});

test("Paraşüt invoice details reject estimates, missing products and discounts", () => {
  const raw = { data: { id: "100", attributes: { item_type: "invoice", currency: "TRL", net_total: "72" }, relationships: { contact: { data: { id: "10", type: "contacts" } }, details: { data: [{ id: "d" }] } } }, included: [{ id: "d", type: "sales_invoice_details", attributes: { quantity: "3", unit_price: "20", vat_rate: "20" }, relationships: { product: { data: { id: "20", type: "products" } } } }] };
  assert.equal(parseSalesInvoiceDetails(raw).lines[0].quantity, 3);
  assert.throws(() => parseSalesInvoiceDetails({ ...raw, data: { ...raw.data, attributes: { ...raw.data.attributes, item_type: "estimate" } } }));
  assert.throws(() => parseSalesInvoiceDetails({ ...raw, included: [] }));
});

test("external sales stay outside royalty, branch ledger and franchise compliance", () => {
  for (const path of ["./supply-compliance-report.ts", "./operations/health-v4-sources.ts"]) assert.match(readFileSync(new URL(path, import.meta.url), "utf8"), /orderType: "FRANCHISE_SALE"/);
  const service = readFileSync(new URL("./integrations/parasut/invoice-service.ts", import.meta.url), "utf8");
  assert.ok(service.indexOf('order.orderType === "EXTERNAL_SALE"') < service.indexOf("createLedgerDebitForSalesInvoice({"));
  const actions = readFileSync(new URL("../app/orders/external/actions.ts", import.meta.url), "utf8");
  assert.ok(actions.indexOf('requirePermission("invoice")') < actions.indexOf("await matchExternalSaleInvoice"));
});
