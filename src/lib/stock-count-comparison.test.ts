import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareStockCount } from "./stock-count-comparison";

const products = ["a", "b", "c", "d", "e"].map((id, index) => ({ id, name: id, sku: `00${index}`, unit: "Adet" }));
test("comparison reports positive and negative differences, equality and missing counts independently", () => {
  const rows = compareStockCount(products, [{ productId: "a", countedQuantity: 10 }, { productId: "b", countedQuantity: 10 }, { productId: "c", countedQuantity: 10 }, { productId: "d", countedQuantity: 0 }], [{ productId: "a", quantity: 10 }, { productId: "b", quantity: 12 }, { productId: "c", quantity: 8 }]);
  assert.deepEqual(rows.map(row => row.status), ["MATCH", "MORE", "LESS", "MATCH", "NOT_COUNTED"]);
  assert.deepEqual(rows.map(row => row.difference), [0, 2, -2, 0, null]);
  assert.equal(rows[4].counted, null);
  assert.equal(rows[0].sku, "000");
});
test("uncounted draft rows are never zero and fractional kilograms avoid floating point differences", () => {
  const rows = compareStockCount([{ ...products[0], unit: "Kg" }, products[1]], [{ productId: "a", countedQuantity: 0.3 }, { productId: "b", countedQuantity: null }], [{ productId: "a", quantity: 0.1 + 0.2 }, { productId: "b", quantity: 4 }]);
  assert.equal(rows[0].difference, 0);
  assert.equal(rows[1].difference, null);
  assert.equal(rows[1].status, "NOT_COUNTED");
});
test("comparison is warehouse scoped, read-only and accessible only with warehouse permission", () => {
  const page = readFileSync("src/app/warehouse/stock-count-comparison/page.tsx", "utf8");
  assert.match(page, /requirePermission\("warehouse"\)/);
  assert.match(page, /warehouseId: selected.warehouseId/);
  assert.match(page, /RepeatableRead/);
  assert.doesNotMatch(page, /\.(create|update|delete|upsert)(Many)?\(/);
  assert.match(page, /selected.items.map/);
  const navigation = readFileSync("src/lib/navigation.ts", "utf8");
  assert.ok(navigation.indexOf('item("stock",') < navigation.indexOf('item("stockCountComparison",'));
  assert.ok(navigation.indexOf('item("stockCountComparison",') < navigation.indexOf('item("barcodes",'));
});
