import { Prisma } from "@prisma/client";

export function salesMonthRange(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Geçerli bir ay seçin.");
  const [year, value] = month.split("-").map(Number);
  const next = value === 12 ? `${year + 1}-01` : `${year}-${String(value + 1).padStart(2, "0")}`;
  return { from: new Date(`${month}-01T00:00:00+03:00`), to: new Date(`${next}-01T00:00:00+03:00`) };
}

export type MonthlyProductInput = {
  productId: string; name: string; unit: string; currency: string | null;
  quantity: number; sales: number; actualCost: number;
  missingSales: number; missingActualCost: number;
  purchaseQuantity: number; purchaseCost: number; missingPurchaseCost: number;
};

export function monthlyProductMargin(row: MonthlyProductInput) {
  const purchaseUnit = row.currency && row.purchaseQuantity > 0 && !row.missingPurchaseCost
    ? new Prisma.Decimal(row.purchaseCost).div(row.purchaseQuantity) : null;
  const sales = row.currency && !row.missingSales ? new Prisma.Decimal(row.sales) : null;
  const cost = purchaseUnit?.mul(row.quantity) ?? null;
  const margin = sales?.gt(0) && cost != null ? sales.minus(cost).div(sales).mul(100).toDecimalPlaces(2).toNumber() : null;
  const issues = [
    ...(!row.currency ? ["Para birimi eksik"] : []),
    ...(row.missingSales ? [`${row.missingSales} kayıtta satış tutarı eksik`] : []),
    ...(!row.purchaseQuantity ? ["Bu ay kayıtlı mal kabul maliyeti yok"] : row.missingPurchaseCost ? ["Bu ayın mal kabul maliyeti eksik"] : []),
  ];
  return { ...row, purchaseUnit: purchaseUnit?.toNumber() ?? null,
    saleUnit: sales && row.quantity > 0 ? sales.div(row.quantity).toNumber() : null,
    cost: cost?.toDecimalPlaces(2).toNumber() ?? null, salesValue: sales?.toDecimalPlaces(2).toNumber() ?? null,
    margin, issues,
    actualMargin: sales?.gt(0) && !row.missingActualCost ? sales.minus(row.actualCost).div(sales).mul(100).toDecimalPlaces(2).toNumber() : null,
  };
}

export function monthlyMarginTotals(rows: ReturnType<typeof monthlyProductMargin>[]) {
  return [...new Set(rows.map(row => row.currency))].map(currency => {
    const group = rows.filter(row => row.currency === currency);
    const complete = group.filter(row => row.cost != null && row.salesValue != null);
    const cost = complete.reduce((sum, row) => sum.plus(row.cost!), new Prisma.Decimal(0));
    const sales = complete.reduce((sum, row) => sum.plus(row.salesValue!), new Prisma.Decimal(0));
    return { currency, productCount: group.length, complete: complete.length, missing: group.length - complete.length,
      cost: cost.toNumber(), sales: sales.toNumber(),
      margin: sales.gt(0) ? sales.minus(cost).div(sales).mul(100).toDecimalPlaces(2).toNumber() : null };
  });
}
