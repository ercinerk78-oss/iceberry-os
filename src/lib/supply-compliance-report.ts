import { Prisma } from "@prisma/client";
import { confirmedCentralPurchases } from "./operations/health-v4-supply";
import { HEALTH_SUPPLY_TARGET } from "./operations/health-v4";
import { VISIBLE_REVENUE_STATUSES, isFinalRevenueStatus } from "./branch-revenue";
import { evaluationBranchWhere, isEvaluationExcludedHotel } from "./branch-evaluation-eligibility";

export function compliancePeriod(value: string, now = new Date()) {
  if (!/^20\d{2}-(01|03|05|07|09|11)$/.test(value)) throw new Error("Geçerli bir iki aylık dönem seçin.");
  const [year, month] = value.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1, -3));
  const end = new Date(Date.UTC(year, month + 1, 1, -3));
  return { year, month, start, end, asOf: now, activityEnd: new Date(Math.max(start.getTime(), Math.min(end.getTime(), now.getTime()))), complete: end <= now };
}
type Revenue = { id: string; month: number; grossRevenue: number; currency: string; status: string };
type SupplyLine = { id: string; quantity: number; orderedQuantity: number; lineSubtotal: number; currency: string };
export function resolveSupplyBranchId(order: { branchId: string | null; franchisee?: { branches: { id: string }[] } | null }, allowedIds: string[]) {
  if (order.branchId) return allowedIds.includes(order.branchId) ? order.branchId : null;
  const linked = order.franchisee?.branches ?? [];
  return linked.length === 1 && allowedIds.includes(linked[0].id) ? linked[0].id : null;
}
export type ComplianceRow = {
  branchId: string; branchName: string; city: string; currency: string | null;
  grossRevenue: string | null; grossPurchases: string | null; actualRatio: string | null;
  expectedAmount: string | null; shortfall: string | null; coverage: string | null;
  status: "SUFFICIENT" | "BELOW_TARGET" | "MISSING_DATA" | "IN_PROGRESS" | "PROVISIONAL";
  issues: string[]; sourceRecordIds: string[];
};

export function buildComplianceRow(branch: { id: string; branchName: string; city: string }, revenues: Revenue[], deliveries: SupplyLine[], returns: SupplyLine[], period: ReturnType<typeof compliancePeriod>, extraIssues: string[] = []): ComplianceRow {
  const currencies = new Set([...revenues, ...deliveries, ...returns].map(row => row.currency));
  const currency = currencies.size === 1 ? [...currencies][0] : null;
  const issues = [...extraIssues];
  if (currencies.size > 1) issues.push("Farklı para birimleri var; kur dönüşümü yapılmadı.");
  const hasBothMonths = revenues.length === 2 && [period.month, period.month + 1].every(month => revenues.filter(row => row.month === month).length === 1);
  const uniqueMonths = new Set(revenues.map(row => row.month)).size === revenues.length;
  if (!hasBothMonths) issues.push("İki aylık ciro eksik veya mükerrer; görünen tutar kayıtlı aylara aittir.");
  const validRevenue = revenues.length > 0 && uniqueMonths && currency && revenues.every(row => [period.month, period.month + 1].includes(row.month) && VISIBLE_REVENUE_STATUSES.includes(row.status as typeof VISIBLE_REVENUE_STATUSES[number]) && Number.isFinite(row.grossRevenue) && row.grossRevenue >= 0);
  if (revenues.length && !validRevenue) issues.push("Ciro tutarları ve para birimi doğrulanmalıdır.");
  const grossRevenue = validRevenue ? revenues.reduce((sum, row) => sum.plus(row.grossRevenue), new Prisma.Decimal(0)) : null;
  const purchases = confirmedCentralPurchases(deliveries, returns, currency ?? "");
  issues.push(...purchases.issues);
  const grossPurchases = currency && purchases.amount && !extraIssues.length ? purchases.amount : null;
  if (grossRevenue?.eq(0)) issues.push("Ciro sıfır; alım/ciro oranı hesaplanamaz.");
  const comparable = period.complete && grossRevenue?.gt(0) && grossPurchases !== null && issues.length === 0;
  const expected = hasBothMonths ? grossRevenue?.mul(HEALTH_SUPPLY_TARGET).div(100) ?? null : null;
  const actualRatio = comparable ? grossPurchases!.div(grossRevenue!).mul(100) : null;
  return {
    branchId: branch.id, branchName: branch.branchName, city: branch.city, currency,
    grossRevenue: grossRevenue?.toFixed(2) ?? null, grossPurchases: grossPurchases?.toFixed(2) ?? null,
    expectedAmount: expected?.toFixed(2) ?? null, actualRatio: actualRatio?.toFixed(2) ?? null,
    coverage: comparable ? grossPurchases!.div(expected!).mul(100).toFixed(2) : null,
    shortfall: comparable ? Prisma.Decimal.max(0, expected!.minus(grossPurchases!)).toFixed(2) : null,
    status: !period.complete ? "IN_PROGRESS" : !comparable ? "MISSING_DATA" : revenues.some(row => !isFinalRevenueStatus(row.status)) ? "PROVISIONAL" : grossPurchases!.gte(expected!) ? "SUFFICIENT" : "BELOW_TARGET",
    issues: [...new Set([...issues, ...(revenues.some(row => !isFinalRevenueStatus(row.status)) ? ["Taslak veya onay bekleyen ciro içerir; ön değerlendirmedir."] : [])])], sourceRecordIds: [...new Set([...revenues.map(row => row.id), ...purchases.sourceRecordIds])],
  };
}

export async function loadSupplyComplianceReport(tx: Prisma.TransactionClient, value: string, branchIds: string[] | null, query: string, now = new Date()) {
  const period = compliancePeriod(value, now);
  const branches = (await tx.branch.findMany({ where: evaluationBranchWhere({ archivedAt: null, ...(branchIds ? { id: { in: branchIds } } : {}), ...(query ? { OR: [{ branchName: { contains: query, mode: "insensitive" } }, { city: { contains: query, mode: "insensitive" } }] } : {}) }), select: { id: true, branchName: true, city: true, franchiseeId: true, concept: true, conceptType: true }, orderBy: { branchName: "asc" } })).filter(branch => !isEvaluationExcludedHotel(branch));
  const ids = branches.map(row => row.id);
  const groupIds = [...new Set(branches.map(row => row.franchiseeId).filter((id): id is string => !!id))];
  const orderScope = { orderType: "FRANCHISE_SALE", OR: [{ branchId: { in: ids } }, { branchId: null, franchiseeId: { in: groupIds } }] };
  const groupSelect = { branches: { where: { archivedAt: null }, select: { id: true } } };
  const revenues = await tx.branchRevenueRecord.findMany({ where: { branchId: { in: ids }, year: period.year, month: { in: [period.month, period.month + 1] }, periodType: "MONTHLY", status: { in: [...VISIBLE_REVENUE_STATUSES] }, OR: [{ approvedAt: null }, { approvedAt: { lte: now } }] }, select: { id: true, branchId: true, month: true, grossRevenue: true, currency: true, status: true } });
  const orders = await tx.franchiseOrder.findMany({ where: { ...orderScope, status: { notIn: ["CANCELLED", "REJECTED"] } }, select: { id: true, branchId: true, franchisee: { select: groupSelect }, warehouseId: true, currency: true, items: { select: { productId: true, quantity: true, lineTotal: true } } } });
  const movements = await tx.stockMovement.findMany({ where: { movementType: "SHIPMENT_OUT", direction: "OUT", referenceType: "SHIPMENT", referenceId: { in: orders.map(row => row.id) }, occurredAt: { gte: period.start, lt: period.activityEnd } }, select: { id: true, referenceId: true, warehouseId: true, productId: true, quantity: true } });
  const returns = await tx.returnRequest.findMany({ where: { status: "COMPLETED", completedAt: { gte: period.start, lt: period.activityEnd }, order: orderScope }, select: { order: { select: { branchId: true, franchisee: { select: groupSelect }, currency: true } }, items: { select: { id: true, acceptedQuantity: true, orderItem: { select: { quantity: true, lineTotal: true } } } } } });
  return { period, rows: branches.map(branch => {
    const deliveries: SupplyLine[] = [];
    const issues: string[] = [];
    for (const order of orders.filter(row => resolveSupplyBranchId(row, ids) === branch.id)) {
      for (const movement of movements.filter(row => row.referenceId === order.id)) {
        const lines = order.items.filter(item => item.productId === movement.productId);
        if (lines.length !== 1 || movement.warehouseId !== order.warehouseId) { issues.push("Stok çıkışı sipariş kalemi veya depoyla güvenli eşleştirilemedi."); continue; }
        deliveries.push({ id: movement.id, quantity: movement.quantity, orderedQuantity: lines[0].quantity, lineSubtotal: lines[0].lineTotal, currency: order.currency });
      }
    }
    const refunds = returns.filter(row => resolveSupplyBranchId(row.order, ids) === branch.id).flatMap(row => row.items.map(item => ({ id: item.id, quantity: item.acceptedQuantity, orderedQuantity: item.orderItem.quantity, lineSubtotal: item.orderItem.lineTotal, currency: row.order.currency })));
    return buildComplianceRow(branch, revenues.filter(row => row.branchId === branch.id), deliveries, refunds, period, issues);
  }) };
}
