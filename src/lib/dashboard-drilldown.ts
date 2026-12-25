import type { Prisma } from "@prisma/client";

export function reportDrilldownWhere(month: string, segment: string, now = new Date()): Prisma.LeadWhereInput | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !["all", "appointments", "completed"].includes(segment)) return null;
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    leadDate: { gte: new Date(Date.UTC(year, monthNumber - 1, 1, -3)), lt: new Date(Date.UTC(year, monthNumber, 1, -3)), lte: now },
    OR: [{ leadCategory: null }, { leadCategory: { not: "INVALID_FORM" } }],
    ...(segment === "appointments" ? { appointments: { some: { status: { not: "CANCELLED" } } } } : {}),
    ...(segment === "completed" ? { appointments: { some: { status: "COMPLETED" } } } : {}),
  };
}

export function lowStockRow(product: { minimumStockLevel: number }, stock: { availableQuantity: number }) {
  return product.minimumStockLevel > 0 && stock.availableQuantity <= product.minimumStockLevel;
}

export function dashboardStockProducts<T extends { minimumStockLevel: number; currency: string; stocks: { availableQuantity: number }[] }>(products: T[], filter: string, currency: string) {
  return products.filter(product => (!currency || product.currency === currency) && (filter !== "low" || product.stocks.some(stock => lowStockRow(product, stock))));
}

export function matchesMachineTechnicalGroup(status: string, group?: string) {
  if (group === "attention") return ["FAULTY", "IN_REPAIR"].includes(status);
  if (group === "unavailable") return ["OUT_OF_SERVICE", "RETIRED"].includes(status);
  return true;
}

export function filterHealthRanking<T extends { latestScore: number | null }>(rows: T[], filter: string) {
  return rows.filter(row => filter === "scored" ? row.latestScore !== null : filter === "waiting" ? row.latestScore === null : true);
}

export function dashboardHref(path: string, params: Record<string, string | number>, anchor?: string) {
  const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
  return `${path}${query.size ? `?${query}` : ""}${anchor ? `#${anchor}` : ""}`;
}
