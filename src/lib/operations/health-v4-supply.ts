import { Prisma } from "@prisma/client";
import { DAY_MS } from "@/lib/operations/health-v4";

type RevenueRow = { id: string; periodType: string; year: number; month: number; periodStart: Date; netRevenue: number | null; currency: string };
const dayStart = (date: Date) => {
  const shifted = new Date(date.getTime() + 3 * 3_600_000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), -3));
};
export function supplyWindow(asOf: Date, openingDate: Date | null) {
  const end = dayStart(asOf);
  const start = new Date(end.getTime() - 90 * DAY_MS);
  const opening = openingDate ? dayStart(openingDate) : null;
  return { start, end, activityStart: opening && opening > start ? opening : start, activeDays: opening ? Math.max(0, Math.floor((end.getTime() - opening.getTime()) / DAY_MS)) : null };
}

export function confirmedNetRevenue(rows: RevenueRow[], start: Date, end: Date, currency: string) {
  const covered = new Set<number>();
  const usedIds: string[] = [], issues: string[] = [];
  let amount = new Prisma.Decimal(0);
  const monthly = rows.filter(row => row.periodType === "MONTHLY").map(row => ({ row, start: new Date(Date.UTC(row.year, row.month - 1, 1, -3)), end: new Date(Date.UTC(row.year, row.month, 1, -3)) }));
  const add = (row: RevenueRow, first: Date, last: Date) => {
    if (row.netRevenue == null || !Number.isFinite(row.netRevenue) || row.netRevenue < 0 || row.currency !== currency) { issues.push("Net ciro veya para birimi eksik/uyumsuz."); return; }
    const days: number[] = [];
    for (let day = first.getTime(); day < last.getTime(); day += DAY_MS) days.push(day);
    if (days.some(day => covered.has(day))) { issues.push("Çakışan veya mükerrer ciro dönemi."); return; }
    days.forEach(day => covered.add(day));
    amount = amount.plus(row.netRevenue); usedIds.push(row.id);
  };
  for (const item of monthly) if (item.start >= start && item.end <= end) add(item.row, item.start, item.end);
  for (const row of rows.filter(row => row.periodType === "DAILY")) {
    const day = dayStart(row.periodStart);
    if (day < start || day >= end) continue;
    if (monthly.some(item => item.start >= start && item.end <= end && day >= item.start && day < item.end)) continue;
    add(row, day, new Date(day.getTime() + DAY_MS));
  }
  const days = Math.max(0, Math.round((end.getTime() - start.getTime()) / DAY_MS));
  if (covered.size !== days || !days) issues.push("90 günlük dönemin tüm faaliyet günleri için onaylı net ciro yok; aylık ciro tahminen bölünmedi.");
  return { amount: issues.length ? null : amount, issues: [...new Set(issues)], sourceRecordIds: usedIds };
}

type SupplyLine = { id: string; quantity: number; orderedQuantity: number; lineSubtotal: number; currency: string };
export function confirmedCentralPurchases(deliveries: SupplyLine[], returns: SupplyLine[], currency: string) {
  let amount = new Prisma.Decimal(0);
  const issues: string[] = [], sourceRecordIds: string[] = [];
  const seen = new Set<string>();
  const add = (row: SupplyLine, sign: 1 | -1) => {
    if (seen.has(row.id)) { issues.push("Mükerrer sevkiyat veya iade kalemi."); return; }
    seen.add(row.id);
    if (![row.quantity, row.orderedQuantity, row.lineSubtotal].every(Number.isFinite) || row.quantity < 0 || row.orderedQuantity <= 0 || row.quantity > row.orderedQuantity || row.lineSubtotal < 0 || row.currency !== currency) { issues.push("Teslimat/iade miktarı, fiyatı veya para birimi doğrulanmalıdır."); return; }
    amount = amount.plus(new Prisma.Decimal(row.lineSubtotal).div(row.orderedQuantity).mul(row.quantity).mul(sign));
    sourceRecordIds.push(row.id);
  };
  deliveries.forEach(row => add(row, 1)); returns.forEach(row => add(row, -1));
  if (!deliveries.length) issues.push("Teslim edilmiş alım bulunamadı; veri akışı doğrulanmadan sıfır alım kabul edilmedi.");
  if (amount.lt(0)) issues.push("İade tutarı teslimat tutarından yüksek; dönem mutabakatı gerekiyor.");
  return { amount: issues.length ? null : amount.toDecimalPlaces(2), issues: [...new Set(issues)], sourceRecordIds };
}
