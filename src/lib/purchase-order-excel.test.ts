import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { purchaseOrderExcel, type PurchaseOrderExcelInput } from "./purchase-order-excel";
import { purchaseOrderImage } from "./purchase-order-image-service";

export const sampleOrder: PurchaseOrderExcelInput = {
  orderNumber: "PO-20261113-BD4563", orderDate: new Date("2026-11-13T00:00:00+03:00"),
  expectedDeliveryDate: new Date("2026-11-23T00:00:00+03:00"), currency: "TRY", grandTotal: "124678.44",
  supplier: { name: "EK GIDA", phone: "0505 984 98 44" },
  warehouse: { name: "Iceberry Merkez Depo", address: "Ayanoğlu Mahallesi, 1928. Sokak No:8A, Iceberry Global Merkez 07020 Kepez/Antalya Iceberry Merkez Depo" },
  notes: "Örnek çıktı: CSV sipariş değerleri ve referans şablon iletişim bilgileri kullanılmıştır.",
  items: [{ productName: "FROZEN YOGURT KARIŞIMI KOLİ 12*750GR", sku: "2236", orderedQuantity: 720, unit: "Adet", unitPrice: "171.45", vatRate: "1", discountRate: "0", notes: "beklemede" }],
  approvals: [{ actedAt: new Date("2026-11-18T10:00:00Z"), comment: "Satın alma siparişi tedarikçiye gönderildi olarak işaretlendi." }],
};

test("purchase export matches supplied layout and removes supplier and SKU", async () => {
  const bytes = await purchaseOrderExcel(sampleOrder);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  const sheet = book.getWorksheet("Sip.Formu")!;
  assert.equal(sheet.getCell("C4").value, sampleOrder.orderNumber);
  assert.equal(sheet.getCell("B8").value, sampleOrder.items[0].productName);
  const content = JSON.stringify(sheet.getSheetValues());
  for (const removed of ["EK GIDA", "2236", "ÜRÜN STOK KODU"]) assert.ok(!content.includes(removed));
  assert.equal(sheet.getCell("D8").value, "Adet");
  assert.equal(sheet.getCell("E8").value, 171.45);
  assert.equal((sheet.getCell("G2").value as Date).toISOString().slice(0,10), "2026-11-13");
  assert.equal(sheet.getCell("H8").result, 124678.44);
  assert.equal(sheet.getCell("I13").result, 124678.44);
  assert.equal(sheet.getCell("H8").formula, "ROUND(L8+M8,2)");
  assert.equal(sheet.getCell("I13").formula, "SUM(H8:H8)");
  assert.equal(sheet.getImages().length, 1);
  assert.equal(sheet.getColumn("J").hidden, true);
  assert.equal(sheet.getColumn("G").hidden, true);
  assert.equal(sheet.getRow(11).hidden, true);
  assert.equal(sheet.getColumn("B").width, 40);
  assert.equal(sheet.getColumn("C").width, 11);
});

test("export handles extra lines, rounded discounts, foreign currency and formula-like text safely", async () => {
  const input = { ...sampleOrder, currency: "EUR", items: [
    { ...sampleOrder.items[0], sku: "001", productName: "=HYPERLINK(test)", orderedQuantity: 3, unitPrice: "0.33", vatRate: "20", discountRate: "10" },
    { ...sampleOrder.items[0], sku: "002", orderedQuantity: 1, unitPrice: "10", vatRate: "10", discountRate: "0" },
  ] };
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await purchaseOrderExcel(input));
  const sheet = book.getWorksheet("Sip.Formu")!;
  assert.equal(sheet.getCell("B8").value, "=HYPERLINK(test)");
  assert.equal(sheet.getCell("H8").result, 1.07);
  assert.equal(sheet.getCell("H9").result, 11);
  assert.equal(sheet.getCell("I14").result, 12.07);
  assert.match(sheet.getCell("I14").numFmt, /EUR/);
});

test("export removes delivery, contact and approval notes and never freezes or repeats rows", async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await purchaseOrderExcel(sampleOrder));
  const sheet = book.getWorksheet("Sip.Formu")!;
  assert.equal(sheet.getCell("C5").value, "Ayanoğlu Mahallesi, 1928 Sokak No: 8A Iceberry Global Merkez 07020 Kepez / ANTALYA");
  const content = JSON.stringify(sheet.getSheetValues());
  for (const removed of ["BEKLENEN TESLİM TARİHİ", "İrtibat No", sampleOrder.supplier.phone!, "Son Notlar", sampleOrder.approvals[0].comment!]) assert.equal(content.includes(removed), false);
  assert.ok(!content.includes("Sipariş Notu"));
  assert.ok(!content.includes(sampleOrder.notes!));
  assert.ok(!content.includes(sampleOrder.items[0].notes!));
  assert.ok(sheet.views.every(view => view.state === "normal"));
  assert.equal(sheet.pageSetup.printTitlesRow, undefined);
  assert.equal(sheet.getCell("B7").value, "ÜRÜN ADI");
});

test("empty order has zero totals and no inverted formula ranges", async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await purchaseOrderExcel({ ...sampleOrder, items: [], grandTotal: 0, notes: null }));
  const sheet = book.getWorksheet("Sip.Formu")!;
  assert.equal(sheet.getCell("I12").result, 0);
  assert.equal(sheet.getCell("I12").formula, "0");
});

test("JPG omits hidden fields and retains discounted totals from the workbook", async () => {
  const model = await purchaseOrderImage({ ...sampleOrder, notes: null, items: [{ ...sampleOrder.items[0], discountRate: 10 }] });
  const text = model.cells.map(cell => cell.text).join("\n");
  for (const hidden of ["EK GIDA", "2236", "İskonto", "ÜRÜN STOK KODU"]) assert.ok(!text.includes(hidden));
  assert.ok(text.includes("112.210,60 TRY"));
  assert.ok(text.includes("13.11.2026"));
  assert.ok(text.includes(sampleOrder.items[0].productName));
  assert.ok(model.cells.every(cell => cell.width > 0 && cell.height > 0 && cell.x >= 0 && cell.y >= 0));
  assert.ok(model.width > 800 && model.height > 200);
});

test("internal stock notes are absent from both Excel cells and the JPG model, not merely hidden", async () => {
  const internalNote = "INTERNAL-STOCK-93821: depoda 420 adet mevcut";
  const lineNote = "INTERNAL-LINE-62510: depodaki stok 17";
  const input = { ...sampleOrder, notes: internalNote, items: [{ ...sampleOrder.items[0], notes: lineNote }] };
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await purchaseOrderExcel(input));
  const sheet = book.worksheets[0];
  const excelContent = JSON.stringify(sheet.model);
  const imageContent = JSON.stringify(await purchaseOrderImage(input));
  for (const text of [internalNote, lineNote, "Sipariş Notu", '"Not"']) {
    assert.equal(excelContent.includes(text), false);
    assert.equal(imageContent.includes(text), false);
  }
  assert.ok(sheet.model.merges.includes("H7:I7"));
  assert.ok(sheet.model.merges.includes("H8:I8"));
  assert.equal(sheet.getCell("H8").result, 124678.44);
  assert.equal(sheet.getCell("I13").result, 124678.44);
});
