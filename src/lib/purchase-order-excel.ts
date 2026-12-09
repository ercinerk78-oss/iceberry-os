import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { calculatePurchaseLine, calculatePurchaseTotals } from "@/lib/procurement";

type Numeric = number | string | { toString(): string };
export type PurchaseOrderExcelInput = {
  orderNumber: string; orderDate: Date; expectedDeliveryDate: Date | null; currency: string;
  notes: string | null; grandTotal: Numeric;
  supplier: { name: string; phone: string | null };
  warehouse: { name: string; address: string | null };
  items: { productName: string; sku: string; orderedQuantity: number; unit: string;
    unitPrice: Numeric; vatRate: Numeric; discountRate: Numeric; notes: string | null }[];
  approvals: { actedAt: Date; comment: string | null }[];
};

function excelDate(date: Date) {
  const value = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
  return new Date(value + "T00:00:00Z");
}

export async function purchaseOrderWorkbook(order: PurchaseOrderExcelInput) {
  const book = new ExcelJS.Workbook();
  book.creator = "Iceberry OS";
  book.calcProperties.fullCalcOnLoad = true;
  const sheet = book.addWorksheet("Sip.Formu", {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: .25, right: .25, top: .35, bottom: .35, header: .15, footer: .15 } },
    views: [{ state: "normal", showGridLines: false }],
  });
  sheet.columns = [3, 40, 11, 15, 12, 7.21875, 9.77734375, 13, 19, 6.109375, 10.21875, 17.109375, 18.44140625].map((width) => ({ width }));
  sheet.properties.defaultRowHeight = 14.4;
  for (const col of ["G","J","K","L","M"]) sheet.getColumn(col).hidden = true;
  sheet.mergeCells("B1:J1");
  sheet.getRow(1).height = 88;
  const logo = book.addImage({ base64: "data:image/png;base64," + (await readFile(path.join(process.cwd(), "public", "purchase-order-logo.png"))).toString("base64"), extension: "png" });
  sheet.addImage(logo, { tl: { col: 1, row: 0 }, ext: { width: 90, height: 96 } });
  const fill = "FFEAF0E7";
  function merged(range: string, value: ExcelJS.CellValue) {
    sheet.mergeCells(range);
    sheet.getCell(range.split(":")[0]).value = value;
  }
  merged("B2:F2", "SİPARİŞ TARİHİ"); merged("G2:J2", excelDate(order.orderDate));
  sheet.getCell("G2").numFmt = "dd.mm.yyyy";
  [["Şube",order.warehouse.name],["Sip NO",order.orderNumber]].forEach(([label,value],i) => {
    sheet.getCell(i+3,2).value = label;
    merged(`C${i+3}:J${i+3}`, value);
    sheet.getRow(i+3).height = 23;
  });
  merged("B5:B6", "SEVK ADRESİ");
  merged("C5:J6", "Ayanoğlu Mahallesi, 1928 Sokak No: 8A Iceberry Global Merkez 07020 Kepez / ANTALYA");
  sheet.getRow(5).height = sheet.getRow(6).height = 25;
  const headerRow = 7;
  const firstItemRow = headerRow + 1;
  const headers = ["ÜRÜN ADI","MİKTAR","BİRİM","Birim Fiyat","KDV (%)","İskonto (%)","Toplam","Not"];
  sheet.getRow(headerRow).values = [undefined, ...headers];
  sheet.getRow(headerRow).height = 34;
  const currency = order.currency.toUpperCase().replace(/[^A-Z]/g, "") || "TRY";
  const currencyFormat = `#,##0.00 "${currency}"`;
  const calculated = order.items.map((item,i) => {
    const row = i + firstItemRow;
    const price = Number(item.unitPrice.toString()), vat = Number(item.vatRate.toString()), discount = Number(item.discountRate.toString());
    if (![item.orderedQuantity,price,vat,discount].every(Number.isFinite)) throw new Error("Sipariş sayısal alanları geçersiz.");
    const amounts = calculatePurchaseLine({ quantity: item.orderedQuantity, unitPrice: price, vatRate: vat, discountRate: discount });
    sheet.getRow(row).values = [undefined, item.productName.trim(), item.orderedQuantity, item.unit, price, vat, discount, null, item.notes ?? ""];
    const formulas = {
      J: [`ROUND(C${row}*E${row},2)`, amounts.lineSubtotal],
      K: [`ROUND(J${row}*G${row}/100,2)`, amounts.lineDiscount],
      L: [`J${row}-K${row}`, amounts.lineSubtotal-amounts.lineDiscount],
      M: [`ROUND(L${row}*F${row}/100,2)`, amounts.lineVat],
      H: [`ROUND(L${row}+M${row},2)`, amounts.lineTotal],
    } as const;
    for (const [column,[formula,result]] of Object.entries(formulas)) sheet.getCell(`${column}${row}`).value = { formula, result };
    sheet.getCell(`B${row}`).numFmt = "@";
    sheet.getCell(`C${row}`).numFmt = "General";
    for (const col of ["E","H"]) sheet.getCell(`${col}${row}`).numFmt = currencyFormat;
    for (const col of ["F","G"]) sheet.getCell(`${col}${row}`).numFmt = '0.00"%"';
    sheet.getRow(row).height = Math.max(32, Math.ceil(item.productName.length/35)*14, Math.ceil((item.notes ?? "").length/18)*14);
    return amounts;
  });
  const totals = calculatePurchaseTotals(calculated);
  const end = headerRow + order.items.length;
  let line = end + 2;
  for (const [label,col,result] of [
    ["Ara Toplam","J",totals.subtotal],["İskonto Toplamı","K",totals.discountTotal],
    ["KDV Toplamı","M",totals.vatTotal],["Genel Toplam","H",totals.grandTotal],
  ] as const) {
    merged(`B${line}:H${line}`, label);
    sheet.getCell(`I${line}`).value = { formula: order.items.length ? `SUM(${col}${firstItemRow}:${col}${end})` : "0", result };
    sheet.getCell(`I${line}`).numFmt = currencyFormat;
    sheet.getRow(line).height = 23;
    if (col === "K") sheet.getRow(line).hidden = true;
    line++;
  }
  if (Math.abs(Number(order.grandTotal.toString()) - totals.grandTotal) > .011) {
    merged(`B${line}:J${line}`, "Uyarı: Hesaplanan toplam ile sistemde kayıtlı toplam farklı. Sipariş mutabakatını kontrol edin.");
    sheet.getRow(line++).height = 34;
  }
  function note(label: ExcelJS.CellValue, text: string) {
    sheet.getCell(line,2).value = label;
    merged(`C${line}:J${line}`, text);
    sheet.getRow(line).height = Math.min(400,Math.max(26,Math.ceil(text.length/75)*16));
    line++;
  }
  if (order.notes) { line++; note("Sipariş Notu", order.notes); }
  for (let row=1;row<line;row++) {
    for (let col=2;col<=10;col++) {
      const cell = sheet.getCell(row,col);
      cell.font = { name: "Calibri", size: row===headerRow ? 10 : 11, bold: row===2 || row===headerRow || (row>end && col===2) };
      cell.alignment = { vertical: "middle", horizontal: row===headerRow || row===2 || (col===3 && row>headerRow && row<=end) ? "center" : undefined, wrapText: true };
      if (row>=2) cell.border = { top: {style:"thin",color:{argb:"FFD1D8CE"}}, bottom:{style:"thin",color:{argb:"FFD1D8CE"}}, left:{style:"thin",color:{argb:"FFD1D8CE"}}, right:{style:"thin",color:{argb:"FFD1D8CE"}} };
      if (row===headerRow || row===2) cell.fill = { type:"pattern",pattern:"solid",fgColor:{argb:fill} };
    }
  }
  for (let row=end+2;row<=end+5;row++) sheet.getRow(row).font = { name:"Calibri", size:11, bold:true };
  sheet.pageSetup.printArea = `B1:J${line-1}`;
  sheet.headerFooter.oddFooter = `&L${order.orderNumber.replaceAll("&","&&")}&R&P / &N`;
  return book;
}

export async function purchaseOrderExcel(order: PurchaseOrderExcelInput) {
  return (await purchaseOrderWorkbook(order)).xlsx.writeBuffer();
}
