import type ExcelJS from "exceljs";
import { purchaseOrderWorkbook, type PurchaseOrderExcelInput } from "./purchase-order-excel";
import type { PurchaseOrderImage } from "./purchase-order-image";

function displayValue(cell: ExcelJS.Cell) {
  const value = cell.value;
  const result = value && typeof value === "object" && "formula" in value ? value.result ?? 0 : value;
  if (result instanceof Date) return new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC" }).format(result);
  if (typeof result === "number") {
    const currency = cell.numFmt.match(/"([A-Z]{3})"/)?.[1];
    if (currency) return `${result.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
    if (cell.numFmt.includes("%")) return `${result.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
    return result.toLocaleString("tr-TR", { useGrouping: cell.numFmt !== "General", maximumFractionDigits: 9 });
  }
  return typeof result === "string" ? result : "";
}

export async function purchaseOrderImage(order: PurchaseOrderExcelInput): Promise<PurchaseOrderImage> {
  const book = await purchaseOrderWorkbook(order);
  const sheet = book.worksheets[0];
  const x = [0, 0, 0];
  for (let col = 2; col <= 10; col++) x[col + 1] = x[col] + (sheet.getColumn(col).hidden ? 0 : Math.round((sheet.getColumn(col).width ?? 8.43) * 7 + 5));
  const y = [0, 0];
  for (let row = 1; row <= sheet.rowCount; row++) y[row + 1] = y[row] + (sheet.getRow(row).hidden ? 0 : (sheet.getRow(row).height ?? sheet.properties.defaultRowHeight ?? 14.4) * 4 / 3);
  const merges = (sheet.model.merges ?? []).map(range => {
    const match = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(range)!;
    const column = (label: string) => [...label].reduce((n, char) => n * 26 + char.charCodeAt(0) - 64, 0);
    return { address: `${match[1]}${match[2]}`, start: column(match[1]), end: column(match[3]), top: Number(match[2]), bottom: Number(match[4]) };
  });
  const cells: PurchaseOrderImage["cells"] = [];
  for (let row = 1; row <= sheet.rowCount; row++) {
    if (sheet.getRow(row).hidden) continue;
    for (let col = 2; col <= 10; col++) {
      const cell = sheet.getCell(row, col);
      if (cell.isMerged && cell.master.address !== cell.address) continue;
      const merge = merges.find(value => value.address === cell.address);
      const width = x[(merge?.end ?? col) + 1] - x[col];
      if (!width) continue;
      const result = cell.value && typeof cell.value === "object" && "formula" in cell.value ? cell.value.result : cell.value;
      cells.push({ x: x[col], y: y[row], width, height: y[(merge?.bottom ?? row) + 1] - y[row],
        text: displayValue(cell), fontSize: (cell.font?.size ?? 11) * 4 / 3, bold: Boolean(cell.font?.bold),
        align: cell.alignment?.horizontal === "center" ? "center" : cell.alignment?.horizontal === "right" || typeof result === "number" ? "right" : "left",
        fill: cell.fill?.type === "pattern" && cell.fill.pattern === "solid" ? `#${cell.fill.fgColor?.argb?.slice(-6) ?? "ffffff"}` : "#ffffff",
        border: Boolean(cell.border?.top?.style || cell.border?.bottom?.style),
      });
    }
  }
  return { orderNumber: order.orderNumber, width: x[11], height: y[sheet.rowCount + 1], cells };
}
