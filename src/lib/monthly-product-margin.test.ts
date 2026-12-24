import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { monthlyProductMargin, monthlyMarginTotals, salesMonthRange, type MonthlyProductInput } from "./monthly-product-margin";

const base: MonthlyProductInput = { productId: "p", name: "Çay", unit: "Kg", currency: "TRY", quantity: 12,
  sales: 1800, actualCost: 900, missingSales: 0, missingActualCost: 0,
  purchaseQuantity: 20, purchaseCost: 2000, missingPurchaseCost: 0 };

test("monthly scenario uses weighted month purchases and margin, not markup or shipment cost", () => {
  const row = monthlyProductMargin(base);
  assert.equal(row.purchaseUnit, 100);
  assert.equal(row.cost, 1200);
  assert.equal(row.saleUnit, 150);
  assert.equal(row.margin, 33.33);
  assert.equal(row.actualMargin, 50);
  assert.equal(monthlyProductMargin({ ...base, quantity: 0.125, sales: 20 }).cost, 12.5);
});

test("missing historical costs never become current-price estimates or zero-cost profit", () => {
  for (const changed of [{ purchaseQuantity: 0 }, { missingPurchaseCost: 1 }, { currency: null }]) {
    const row = monthlyProductMargin({ ...base, ...changed });
    assert.equal(row.cost, null);
    assert.equal(row.margin, null);
    assert.ok(row.issues.length);
  }
  assert.equal(monthlyProductMargin({ ...base, missingSales: 1 }).salesValue, null);
  assert.equal(monthlyProductMargin({ ...base, sales: 0 }).margin, null);
});

test("totals use matching complete products and keep currency groups separate", () => {
  const totals = monthlyMarginTotals([
    monthlyProductMargin(base), monthlyProductMargin({ ...base, productId: "missing", purchaseQuantity: 0 }),
    monthlyProductMargin({ ...base, currency: "EUR" }),
  ]);
  assert.equal(totals[0].missing, 1);
  assert.equal(totals[0].sales, 1800);
  assert.equal(totals[0].cost, 1200);
  assert.equal(totals[0].margin, 33.33);
  assert.equal(totals.length, 2);
});

test("month boundaries include Istanbul midnight and December rollover", () => {
  assert.equal(salesMonthRange("2026-11").from.toISOString(), "2026-10-31T21:00:00.000Z");
  assert.equal(salesMonthRange("2026-12").to.toISOString(), "2026-12-31T21:00:00.000Z");
  assert.throws(() => salesMonthRange("2026-13"));
});

test("monthly analysis is read-only, excludes transfers and uses recorded receipt costs", () => {
  const service = readFileSync("src/lib/monthly-product-margin-service.ts", "utf8");
  assert.match(service, /PURCHASE_RECEIPT/);
  assert.match(service, /netSalesAmount/);
  assert.doesNotMatch(service, /purchasePrice|\.update|\.create|\.delete/);
  for (const permission of ["warehouse", "procurement"]) {
    const route = readFileSync(`src/app/${permission}/product-margins/export/route.ts`, "utf8");
    assert.ok(route.includes(`marginExportHandler("${permission}")`));
  }
  assert.match(readFileSync("src/lib/product-margin-export.ts", "utf8"), /await requirePermission\(permission\)/);
});
