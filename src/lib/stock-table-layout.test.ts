import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("stock columns follow the requested order without a category or separate label column", () => {
  const page = readFileSync("src/app/warehouse/stock/page.tsx", "utf8");
  const headers = /\{(\["Ürün"[^\n]+\])\.map\(\(header\)/.exec(page);
  assert.ok(headers);
  assert.deepEqual(JSON.parse(headers[1]), ["Ürün", "SKU Stok Kodu", "Fiziksel Stok", "Rezerve Stok", "Kullanılabilir Stok", "Minimum Eşik", "Alış Fiyatı", "Alıştan Stok Değeri", "Satış Fiyatı", "Satıştan Stok Değeri", "Depo", "İşlem ve Etiket"]);
  assert.ok(!page.includes("product.category.name"));
  assert.ok(page.includes("colSpan={7}"));
  assert.ok(page.includes("colSpan={3}"));
  assert.equal((page.match(/<ArchiveProductButton /g) ?? []).length, 2);
  assert.equal((page.match(/<ProductPriceEditor /g) ?? []).length, 2);
  assert.equal((page.match(/>Etiket<\/Link>/g) ?? []).length, 2);
});

test("archiving asks for the product name and cancellation prevents submission", () => {
  const component = readFileSync("src/components/warehouse/archive-product-button.tsx", "utf8");
  assert.ok(component.includes("window.confirm(`${productName} adlı ürünü pasife almak istediğinize emin misiniz?`)"));
  assert.ok(component.includes("event.preventDefault()"));
  assert.ok(component.includes('name="confirmArchive" value="yes"'));
  assert.ok(component.includes("disabled={pending}"));
  const actions = readFileSync("src/app/orders/actions.ts", "utf8");
  const action = actions.slice(actions.indexOf("export async function archiveProduct("), actions.indexOf("export async function adjustStock("));
  assert.ok(action.indexOf('requirePermission("stock_manage")') >= 0);
  assert.ok(action.indexOf('formData.get("confirmArchive") !== "yes"') >= 0);
  assert.ok(action.indexOf('formData.get("confirmArchive")') < action.indexOf("prisma.product.update"));
  assert.ok(!/stock\.(update|create|delete)/i.test(action));
});
