import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { calculateStockMargins, marginTotals, marginMonth, filterMarginRows, type MarginStockRow } from "./product-margin";
import { captureMarginSnapshot } from "./product-margin-service";

const base: MarginStockRow = { productId: "p", name: "Çikolata", unit: "Adet", warehouseId: "w", warehouseName: "Merkez", quantity: 10, purchasePrice: 100, averageCost: 70, salePrice: 150, vatRate: 20, currency: "TRY" };
test("margin divides by sale rather than cost and cost bases remain independent", () => {
  assert.equal(calculateStockMargins([base], "catalog", false)[0].margin, 33.33);
  const average = calculateStockMargins([base], "average", false)[0];
  assert.equal(average.margin, 53.33);
  assert.equal(average.costValue, 700);
});
test("overall margin is sales weighted, never a simple average, and currencies remain separate", () => {
  const totals = marginTotals(calculateStockMargins([
    { ...base, quantity: 1, purchasePrice: 50, salePrice: 100 },
    { ...base, productId: "other", quantity: 9, purchasePrice: 90, salePrice: 100 },
    { ...base, currency: "EUR" },
  ], "catalog", false));
  assert.equal(totals[0].margin, 14);
  assert.equal(totals[0].costValue, 860);
  assert.equal(totals[0].saleValue, 1000);
  assert.equal(totals.length, 2);
});
test("VAT changes displayed values, not the economic net margin", () => {
  const exclusive = marginTotals(calculateStockMargins([base], "catalog", false))[0];
  const inclusive = marginTotals(calculateStockMargins([base], "catalog", true))[0];
  assert.equal(inclusive.costValue, 1200);
  assert.equal(inclusive.saleValue, 1800);
  assert.equal(inclusive.margin, exclusive.margin);
});
test("missing cost, zero sale and negative stock do not invent margins", () => {
  for (const patch of [{ purchasePrice: null }, { salePrice: 0 }, { quantity: -1 }]) {
    assert.equal(marginTotals(calculateStockMargins([{ ...base, ...patch }], "catalog", false))[0].margin, null);
  }
  assert.equal(calculateStockMargins([{ ...base, averageCost: null }], "average", false)[0].margin, null);
  assert.equal(calculateStockMargins([{ ...base, purchasePrice: 200 }], "catalog", false)[0].margin, -33.33);
  assert.equal(marginTotals(calculateStockMargins([{ ...base, quantity: 0 }], "catalog", false))[0].margin, null);
});
test("filters preserve stable identities, Istanbul months and fractional kilograms", () => {
  assert.equal(filterMarginRows([base], "w", "çikolata").length, 1);
  assert.equal(filterMarginRows([base], "other", "").length, 0);
  assert.equal(marginMonth(new Date("2026-12-31T22:00:00Z")), "2027-01");
  assert.equal(calculateStockMargins([{ ...base, quantity: 0.125, unit: "Kg" }], "catalog", false)[0].costValue, 12.5);
});
test("snapshot captures server data once, preserves old names and prices, and never writes stock", async () => {
  let price = 100;
  let saved: { id: string; month: string; createdById: string; rows: unknown; capturedAt: Date } | null = null;
  const tx = {
    productMarginSnapshot: { findUnique: async () => saved, create: async ({ data }: { data: NonNullable<typeof saved> }) => { saved = structuredClone(data); return saved; } },
    warehouseStock: { findMany: async () => [{ productId: "p", warehouseId: "w", quantity: 10, averageCost: 70, product: { id: "p", name: "Çikolata", unit: "Adet", purchasePrice: price, salePrice: 150, vatRate: 20, currency: "TRY" }, warehouse: { id: "w", name: "Merkez" } }] },
    auditLog: { create: async () => ({}) },
  } as unknown as Prisma.TransactionClient;
  const first = await captureMarginSnapshot(tx, "snapshot", "user", new Date("2026-12-24T12:00:00Z"));
  price = 200;
  const replay = await captureMarginSnapshot(tx, "snapshot", "user");
  assert.deepEqual(first, replay);
  assert.equal((replay.rows as unknown as MarginStockRow[])[0].purchasePrice, 100);
  await assert.rejects(captureMarginSnapshot(tx, "snapshot", "other"), /başka bir kullanıcı/);
});
test("only stock managers can capture, no past month can be submitted, and SKU is absent from tables", () => {
  const action = readFileSync("src/app/warehouse/profitability/actions.ts", "utf8");
  assert.match(action, /requirePermission\("stock_manage"\)/);
  assert.doesNotMatch(action, /form.get\("(month|rows|price|quantity)"\)/);
  const service = readFileSync("src/lib/product-margin-service.ts", "utf8");
  assert.doesNotMatch(service, /\.(product|warehouseStock|stockMovement)\.(update|create|delete|upsert)/);
  assert.doesNotMatch(service, /productMarginSnapshot\.(update|delete|upsert)/);
  assert.doesNotMatch(readFileSync("src/components/warehouse/product-margin-table.tsx", "utf8"), /SKU|sku/);
});

test("both menu entries share one analysis and keep context-aware links without bypassing permissions", () => {
  const purchase = readFileSync("src/app/procurement/product-margins/page.tsx", "utf8");
  const warehouse = readFileSync("src/app/warehouse/product-margins/page.tsx", "utf8");
  assert.match(purchase, /permission="procurement"/);
  assert.match(warehouse, /permission="warehouse"/);
  assert.match(purchase, /ProductMarginPage/);
  assert.match(warehouse, /ProductMarginPage/);
  const shared = readFileSync("src/app/warehouse/profitability/margin-page.tsx", "utf8");
  assert.match(shared, /requirePermission\(permission\)/);
  assert.match(shared, /activeHref=\{basePath\}/);
  assert.match(readFileSync("src/app/warehouse/profitability/page.tsx", "utf8"), /defaultTab="sales"/);
});
