import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { productMarginExcel } from "./product-margin-excel";

test("stock margin Excel preserves numeric values, VAT basis, margin and totals without SKU", async () => {
  const buffer = await productMarginExcel([{ productId: "p", name: "Çikolata", warehouseId: "w", warehouseName: "Merkez",
    unit: "Adet", quantity: 10, purchasePrice: 100, averageCost: 90, salePrice: 150, vatRate: 20, currency: "TRY" }], "catalog", true);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const sheet = workbook.worksheets[0];
  assert.equal(sheet.getCell("G6").value, 1200);
  assert.equal(sheet.getCell("H6").value, 1800);
  assert.equal(sheet.getCell("I6").value, 0.3333);
  assert.equal(sheet.getCell("G8").value, 1200);
  assert.equal(sheet.getCell("B1").value, "KDV dahil tutarlar");
  assert.ok(!JSON.stringify(sheet.getRow(5).values).includes("SKU"));
});
