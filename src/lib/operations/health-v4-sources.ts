import { Prisma } from "@prisma/client";
import { healthCodes, healthPeriod, healthResult, HEALTH_SUPPLY_TARGET, portalHealth, bimonthlyRevenueHealth, revenueHealth, summarizeHealth, supplyHealth, supplyForHistoricalTrial, DAY_MS } from "./health-v4";
import { confirmedCentralPurchases } from "./health-v4-supply";
import { evaluationBranchWhere, isEvaluationExcludedHotel } from "../branch-evaluation-eligibility";

export async function loadHealthV4Preview(tx: Prisma.TransactionClient, branchId: string, evaluationMonth: string, _expectedRatio: number | null = null, now = new Date()) {
  void _expectedRatio; // Legacy preview argument cannot override the approved 27% policy.
  const period = healthPeriod(evaluationMonth, now, true);
  const branch = await tx.branch.findFirst({ where: evaluationBranchWhere({ id: branchId, archivedAt: null }), select: { id: true, branchName: true, openingDate: true, concept: true, conceptType: true } });
  if (!branch) throw new Error("Şube bulunamadı.");
  if (isEvaluationExcludedHotel(branch)) throw new Error("Otel şubeleri değerlendirme dışındadır.");
  const finance = healthResult("FINANCE", "WAITING_DATA", "Muhasebe programından dönemin royalty ve tahsilat bilgileri girilmeli.", null, {}, [], "4.2-finance-manual-accounting-70-30");
  const window = { start: period.start, end: period.activityEnd, activityStart: branch.openingDate && branch.openingDate > period.start ? branch.openingDate : period.start, activeDays: branch.openingDate ? Math.max(0, Math.floor((period.activityEnd.getTime() - branch.openingDate.getTime()) / DAY_MS)) : null };
  if (period.trial && !period.historicalTrial) {
    const results = healthCodes.map(code => code === "FINANCE" ? finance : healthResult(code, "WAITING_DATA", "Dönem başlamadı; deneme verisi girilebilir. Resmî hesaplama yapılmaz.", null, code === "SUPPLY" ? { expectedRatio: HEALTH_SUPPLY_TARGET, taxBasis: "VAT_INCLUDED", testMode: true } : {}));
    return { branch, period, supplyWindow: window, currency: null, results, summary: summarizeHealth(results), testMode: true as const };
  }
  const months = period.historicalTrial ? [11] : [period.month, period.month + 1];
  const revenue = await tx.branchRevenueRecord.findMany({ where: { branchId, year: period.year, month: { in: months }, periodType: "MONTHLY", ...(period.historicalTrial ? { status: { in: ["DRAFT", "SUBMITTED", "APPROVED", "LOCKED"] } } : { status: { in: ["APPROVED", "LOCKED"] }, approvedAt: { lt: period.asOf } }) }, select: { id: true, month: true, grossRevenue: true, targetRevenue: true, currency: true } });
  const assignments = await tx.auditAssignment.findMany({ where: { branchId, auditType: "REMOTE_AUDIT", status: { not: "CANCELLED" }, dueAt: { gte: period.start, lt: period.activityEnd } }, select: { id: true, dueAt: true, status: true, audit: { select: { id: true, status: true, submittedAt: true, reviewedAt: true, completedAt: true, maximumScore: true, percentageScore: true } } } });
  const shipments = await tx.shipment.findMany({ where: { status: "DELIVERED", deliveredAt: { gte: window.activityStart, lt: window.end }, order: { branchId, orderType: "FRANCHISE_SALE", status: { notIn: ["CANCELLED", "REJECTED"] } } }, select: { id: true, order: { select: { currency: true } }, items: { select: { id: true, deliveredQuantity: true, shippedQuantity: true, orderItem: { select: { quantity: true, lineTotal: true } } } } } });
  const returns = await tx.returnRequest.findMany({ where: { status: "COMPLETED", completedAt: { gte: window.activityStart, lt: window.end }, order: { branchId, orderType: "FRANCHISE_SALE" } }, select: { id: true, order: { select: { currency: true } }, items: { select: { id: true, acceptedQuantity: true, orderItem: { select: { quantity: true, lineTotal: true } } } } } });
  const currency = revenue[0]?.currency;
  const completeRevenue = period.complete && revenue.length === months.length && months.every(month => revenue.filter(row => row.month === month).length === 1) && revenue.every(row => row.currency === currency && Number.isFinite(row.grossRevenue) && row.grossRevenue >= 0);
  const gross = completeRevenue ? revenue.reduce((sum, row) => sum.plus(row.grossRevenue), new Prisma.Decimal(0)) : null;
  // Reuse quantity and return validation with VAT-inclusive totals.
  const central = confirmedCentralPurchases(shipments.flatMap(shipment => shipment.items.map(item => ({ id: item.id, quantity: item.deliveredQuantity, orderedQuantity: item.orderItem.quantity, lineSubtotal: item.orderItem.lineTotal, currency: shipment.order.currency }))), returns.flatMap(row => row.items.map(item => ({ id: item.id, quantity: item.acceptedQuantity, orderedQuantity: item.orderItem.quantity, lineSubtotal: item.orderItem.lineTotal, currency: row.order.currency }))), currency ?? "");
  if (shipments.some(row => row.items.some(item => item.shippedQuantity > 0 && item.deliveredQuantity <= 0))) central.issues.push("Teslim miktarı doğrulanmamış.");
  const supply = supplyHealth({ netRevenue: gross, netPurchases: central.amount, expectedRatio: HEALTH_SUPPLY_TARGET, activeDays: window.activeDays, sourceRecordIds: [...revenue.map(row => row.id), ...central.sourceRecordIds, ...shipments.map(row => row.id), ...returns.map(row => row.id)], issues: [...central.issues, ...(completeRevenue ? [] : ["İki aylık dönem ve her iki ayın onaylı KDV dahil ciroları bekleniyor."])] });
  supply.method = "4.1-supply-bimonthly-gross-27-shadow";
  Object.assign(supply.rawInputSnapshot, { taxBasis: "VAT_INCLUDED", periodStart: period.start.toISOString(), periodEnd: period.end.toISOString() });
  const revenueResult = period.historicalTrial ? revenueHealth(revenue) : bimonthlyRevenueHealth(revenue, period.month);
  if (period.historicalTrial) {
    revenueResult.method = "4.2-november-2026-trial";
    revenueResult.message = revenueResult.score === null ? revenueResult.message : "Kasım 2026 denemesi: kayıtlı ciro hedefe bölündü; taslak ve onay bekleyen cirolar yalnız bu denemede kullanılır.";
    Object.assign(revenueResult.rawInputSnapshot, { testMode: true });
    supply.message = completeRevenue ? supply.message : "Kasım 2026 için geçerli KDV dahil ciro bekleniyor.";
  }
  const results = [revenueResult, finance, portalHealth(assignments, period.asOf), supplyForHistoricalTrial(supply, period.historicalTrial)];
  if (branch.openingDate && branch.openingDate > period.start && branch.openingDate < period.end) results[0] = healthResult("REVENUE", "WAITING_VERIFICATION", "Açılış dönemi hedefi doğrulanmalıdır; otomatik bölünmedi.");
  if (!period.complete) results[0] = healthResult("REVENUE", "WAITING_DATA", "İki aylık dönem henüz tamamlanmadı.");
  for (const code of healthCodes) if (!results.some(row => row.code === code)) results.push(healthResult(code, "WAITING_DATA", "Manuel veri bekleniyor."));
  return { branch, period, supplyWindow: window, currency: currency ?? null, results, summary: summarizeHealth(results), testMode: true as const };
}
