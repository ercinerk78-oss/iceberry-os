import { strict as assert } from "node:assert";
import test from "node:test";

import { orderSchema, productSchema } from "@/lib/validations/order";
import { readFileSync } from "node:fs";

test("orders accept a standalone branch or an existing group, but require a destination", () => {
  const order = { warehouseId: "warehouse", items: [{ productId: "product", quantity: 1 }] };
  assert.equal(orderSchema.parse({ ...order, branchId: "branch" }).franchiseeId, undefined);
  assert.equal(orderSchema.parse({ ...order, franchiseeId: "group" }).branchId, undefined);
  assert.equal(orderSchema.safeParse(order).success, false);
});

test("manual short shipment is explicit and does not change ordered quantity", () => {
  const input = { branchId: "branch", warehouseId: "warehouse", items: [{ productId: "product", quantity: 10, manualShortShipment: true }] };
  const parsed = orderSchema.parse(input);
  assert.equal(parsed.items[0].manualShortShipment, true);
  assert.equal(parsed.items[0].quantity, 10);
  assert.equal(orderSchema.parse({ ...input, items: [{ productId: "product", quantity: 1 }] }).items[0].manualShortShipment, false);
  assert.equal(orderSchema.safeParse({ ...input, items: [{ productId: "product", quantity: -1 }] }).success, false);
});

test("productSchema treats empty warehouse product money fields as zero", () => {
  const product = productSchema.parse({
    name: "Magnolya Karışımı",
    sku: "MAG-001",
    barcode: "",
    categoryId: "cat_sauces",
    unit: "Adet",
    vatRate: "10",
    purchasePrice: "",
    salePrice: "",
    currency: "TRY",
    minimumStockLevel: "",
    description: "",
  });

  assert.equal(product.purchasePrice, 0);
  assert.equal(product.salePrice, 0);
  assert.equal(product.minimumStockLevel, 0);
  assert.equal(product.vatRate, 10);
});

test("new products optionally map to an existing supplier without changing product prices", () => {
  const input = { name: "Yeni ürün", sku: "001", categoryId: "category", unit: "Adet", purchasePrice: "6.50", salePrice: "9" };
  for (const supplierId of [undefined, "", "   "]) assert.equal(productSchema.parse({ ...input, supplierId }).supplierId, undefined);
  const parsed = productSchema.parse({ ...input, supplierId: " supplier-1 " });
  assert.equal(parsed.supplierId, "supplier-1");
  assert.equal(parsed.sku, "001");
  assert.equal(parsed.purchasePrice, 6.5);
  assert.equal(parsed.salePrice, 9);
  assert.equal(productSchema.safeParse({ ...input, supplierId: "a".repeat(101) }).success, false);
});

test("product creation authorizes and validates an active supplier inside the product transaction", () => {
  const source = readFileSync("src/app/orders/actions.ts", "utf8");
  const action = source.slice(source.indexOf("export async function createProduct("), source.indexOf("export async function archiveProduct("));
  assert.ok(action.indexOf('requirePermission("stock_manage")') >= 0);
  assert.ok(action.indexOf('requirePermission("stock_manage")') < action.indexOf("prisma.$transaction"));
  assert.ok(action.indexOf("prisma.$transaction") < action.indexOf("tx.supplier.findFirst"));
  assert.ok(action.includes('id: supplierId, archivedAt: null, status: "ACTIVE"'));
  assert.ok(action.indexOf("if (!supplier)") < action.indexOf("tx.product.create"));
  assert.ok(action.includes("supplierProducts: supplierId ? { create:"));
  assert.ok(action.includes("const { supplierId, ...data }"));
  assert.ok(action.includes("tx.auditLog.create"));
  assert.ok(action.includes("Prisma.TransactionIsolationLevel.Serializable"));
  assert.ok(!action.includes("supplier.create"));
});
