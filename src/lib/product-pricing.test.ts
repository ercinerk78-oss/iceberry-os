import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseProductPrice, productPriceInput, productPriceChangeSchema } from "./product-pricing";

test("product prices accept Turkish currency input without losing fractional unit prices", () => {
  for (const [text, expected] of [["6,50",6.5],["1.250,50",1250.5],["0",0],["0,000001234",0.000001234],[" 2500 ",2500]] as const)
    assert.equal(parseProductPrice(text), expected);
  for (const text of ["", "-5", "1e3", "Infinity", "2,3,4", "6.50", "1.23,45", "1000000001", "1,1234567890"])
    assert.ok(Number.isNaN(parseProductPrice(text)),text);
  for (const value of [0,6.5,1234.56,0.000001234,1e9]) assert.equal(parseProductPrice(productPriceInput(value)),value);
});
test("price updates validate version, identity and price boundaries", () => {
  const valid = {productId:"product",expectedUpdatedAt:new Date().toISOString(),purchasePrice:0,salePrice:1.23456789};
  assert.ok(productPriceChangeSchema.safeParse(valid).success);
  for (const invalid of [{purchasePrice:-1},{salePrice:Infinity},{purchasePrice:"6,50"},{salePrice:NaN},
    {productId:""},{expectedUpdatedAt:"bad"},{stockQuantity:10},{salePrice:1e9+1}])
    assert.equal(productPriceChangeSchema.safeParse({...valid,...invalid}).success,false);
});
test("manual price action is authorized and the service only updates product prices and audit", () => {
  const action = readFileSync("src/app/warehouse/stock/price-actions.ts","utf8");
  const service = readFileSync("src/lib/product-pricing-service.ts","utf8");
  assert.ok(action.indexOf('requirePermission("stock_manage")') < action.indexOf("changeProductPrices(input.data"));
  assert.ok(service.includes("Prisma.TransactionIsolationLevel.Serializable"));
  assert.ok(service.includes("updatedAt: product.updatedAt"));
  assert.ok(service.includes("updated.count !== 1"));
  assert.ok(service.includes("db.auditLog.create"));
  assert.ok(service.includes("oldValue:") && service.includes("newValue:"));
  assert.deepEqual([...service.matchAll(/db\.(\w+)\.(?:updateMany|update|create|delete|deleteMany)\(/g)].map(match=>match[1]),["product","auditLog"]);
});
