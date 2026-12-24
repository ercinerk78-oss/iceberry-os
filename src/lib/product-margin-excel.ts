import ExcelJS from "exceljs";
import { calculateStockMargins, marginTotals, type MarginStockRow, type MarginBasis } from "./product-margin";

export async function productMarginExcel(rows: MarginStockRow[], basis: MarginBasis, includeVat: boolean) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Güncel Stok Marjı");
  sheet.addRow(["Güncel Stok Kâr Marj Analizi", includeVat ? "KDV dahil tutarlar" : "KDV hariç tutarlar"]);
  sheet.addRow(["Maliyet esası", basis === "catalog" ? "Güncel alış fiyatı" : "Kayıtlı ortalama stok maliyeti"]);
  sheet.addRow(["Kayıt zamanı", new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" }).format(new Date())]);
  sheet.addRow([]);
  sheet.addRow(["Ürün", "Depo", "Birim", "Fiziksel Stok", "Alış Birim Fiyatı", "Satış Birim Fiyatı", "Alıştan Stok Değeri", "Satıştan Stok Değeri", "Kâr Marjı (KDV Hariç)", "Para Birimi", "Veri Durumu"]);
  const calculated = calculateStockMargins(rows, basis, includeVat);
  for (const row of calculated) {
    const added = sheet.addRow([row.name, row.warehouseName, row.unit, row.quantity, row.displayedCost, row.displayedSale, row.costValue, row.saleValue, row.margin == null ? null : row.margin / 100, row.currency, row.issue ?? "Tam"]);
    for (const index of [4, 5, 6, 7, 8]) added.getCell(index).numFmt = "#,##0.00";
    added.getCell(9).numFmt = "0.00%";
  }
  sheet.addRow([]);
  for (const total of marginTotals(calculated)) {
    const added = sheet.addRow(["TOPLAM", "", "", "", "", "", total.costValue, total.saleValue, total.margin == null ? null : total.margin / 100, total.currency, `${total.incomplete} eksik ürün`]);
    added.font = { bold: true };
    added.getCell(7).numFmt = added.getCell(8).numFmt = "#,##0.00";
    added.getCell(9).numFmt = "0.00%";
  }
  sheet.columns.forEach((column, index) => { column.width = index === 0 ? 48 : index === 1 ? 25 : 22; });
  sheet.getRow(5).font = { bold: true };
  sheet.autoFilter = { from: "A5", to: `K${5 + calculated.length}` };
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
