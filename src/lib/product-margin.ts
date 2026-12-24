import { Prisma } from "@prisma/client";
import { z } from "zod";

const price = z.number().finite().nonnegative();
export const marginRowsSchema = z.array(z.object({
  productId: z.string(), name: z.string(), unit: z.string(), warehouseId: z.string(), warehouseName: z.string(),
  quantity: z.number().finite(), purchasePrice: price.nullable(), averageCost: price.nullable(), salePrice: price,
  vatRate: price.max(100), currency: z.string().min(3).max(3),
}));
export type MarginStockRow = z.infer<typeof marginRowsSchema>[number];
export type MarginBasis = "catalog" | "average";
export const marginMonth = (date: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" }).format(date);

export function filterMarginRows(rows: MarginStockRow[], warehouseId: string, query: string) {
  const search = query.trim().toLocaleLowerCase("tr-TR");
  return rows.filter(row => (!warehouseId || row.warehouseId === warehouseId) && (!search || row.name.toLocaleLowerCase("tr-TR").includes(search)));
}

export function calculateStockMargins(rows: MarginStockRow[], basis: MarginBasis, includeVat: boolean) {
  return rows.map(row => {
    const cost = basis === "average" ? row.averageCost : row.purchasePrice;
    const validQuantity = row.quantity >= 0;
    const factor = new Prisma.Decimal(includeVat ? 1 : 0).mul(row.vatRate).div(100).plus(1);
    const netCost = validQuantity && cost != null ? new Prisma.Decimal(cost).mul(row.quantity) : null;
    const netSale = validQuantity && row.salePrice > 0 ? new Prisma.Decimal(row.salePrice).mul(row.quantity) : null;
    const margin = cost != null && row.salePrice > 0 && validQuantity ? new Prisma.Decimal(row.salePrice).minus(cost).div(row.salePrice).mul(100).toDecimalPlaces(2).toNumber() : null;
    return { ...row, cost, costValue: netCost?.mul(factor).toDecimalPlaces(2).toNumber() ?? null,
      saleValue: netSale?.mul(factor).toDecimalPlaces(2).toNumber() ?? null,
      displayedCost: cost == null ? null : new Prisma.Decimal(cost).mul(factor).toNumber(), displayedSale: new Prisma.Decimal(row.salePrice).mul(factor).toNumber(),
      netCost: netCost?.toNumber() ?? null, netSale: netSale?.toNumber() ?? null, margin,
      issue: !validQuantity ? "Negatif stok" : cost == null ? "Maliyet eksik" : row.salePrice <= 0 ? "Satış fiyatı eksik" : null };
  });
}
export function marginTotals(rows: ReturnType<typeof calculateStockMargins>) {
  const currencies = [...new Set(rows.map(row => row.currency))];
  return currencies.map(currency => {
    const group = rows.filter(row => row.currency === currency && row.quantity !== 0);
    const missingCost = group.some(row => row.netCost == null), missingSale = group.some(row => row.netSale == null);
    const sum = (key: "netCost" | "netSale" | "costValue" | "saleValue") => group.reduce((total, row) => total.plus(row[key] ?? 0), new Prisma.Decimal(0));
    const sale = sum("netSale"), cost = sum("netCost");
    return { currency, productCount: new Set(group.map(row => row.productId)).size, incomplete: group.filter(row => row.issue).length,
      costValue: missingCost ? null : sum("costValue").toDecimalPlaces(2).toNumber(), saleValue: missingSale ? null : sum("saleValue").toDecimalPlaces(2).toNumber(),
      margin: missingCost || missingSale || sale.lte(0) ? null : sale.minus(cost).div(sale).mul(100).toDecimalPlaces(2).toNumber() };
  });
}
