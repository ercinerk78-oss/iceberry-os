import { prisma } from "./prisma";
import { hasPermission, type Permission } from "./permissions";
import { reportError } from "./error-reporting";
import { VISIBLE_REVENUE_STATUSES } from "./branch-revenue";
import { withNonHotelMainBranchWhere } from "./branch-visibility";
import { evaluationBranchWhere, isEvaluationExcludedHotel } from "./branch-evaluation-eligibility";
import { rankBranchHealth } from "./operations/health-ranking";
import { dashboardHref, lowStockRow, reportDrilldownWhere } from "./dashboard-drilldown";

export type DashboardSummary = {
  period: string;
  metrics: { label: string; value: string; warning?: boolean; href?: string }[];
  note?: string;
};
export type DashboardSummaryId = "reports" | "machines" | "health" | "revenues" | "purchases" | "stock";
const number = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
const money = (value: number, currency: string) => new Intl.NumberFormat("tr-TR", { style: "currency", currency, maximumFractionDigits: 2 }).format(value);
const periodLabel = (date: Date) => new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "Europe/Istanbul" }).format(date);

export async function loadManagerDashboardSummaries(user: { role: string; permissions: Permission[] }, today: string, db = prisma, now = new Date()) {
  if (!hasPermission(user.role, "dashboard", user.permissions)) throw new Error("Kontrol paneli için Genel Müdür yetkisi gereklidir.");
  const [year, month] = today.split("-").map(Number);
  const monthStart = new Date(Date.UTC(year, month - 1, 1, -3));
  const previousMonth = new Date(Date.UTC(year, month - 2, 1, -3));
  const load = async (id: DashboardSummaryId, permission: Permission, query: () => Promise<DashboardSummary>) => {
    if (!hasPermission(user.role, permission, user.permissions)) return [id, null] as const;
    try { return [id, await query()] as const; } catch (error) {
      reportError(`MANAGER_DASHBOARD_${id.toUpperCase()}`, error);
      return [id, null] as const;
    }
  };
  const entries = await Promise.all([
    load("reports", "reports", async () => {
      const leadMonth = today.slice(0, 7);
      const where = reportDrilldownWhere(leadMonth, "all", now)!;
      const href = (segment: string) => dashboardHref("/reports", { month: leadMonth, segment }, "report-leads");
      const [total, appointments, completed] = await Promise.all([
        db.lead.count({ where }),
        db.lead.count({ where: { ...where, appointments: { some: { status: { not: "CANCELLED" } } } } }),
        db.lead.count({ where: { ...where, appointments: { some: { status: "COMPLETED" } } } }),
      ]);
      return { period: periodLabel(monthStart), metrics: [
        { label: "Gelen başvuru", value: number(total), href: href("all") },
        { label: "Randevu alınan lead", value: number(appointments), href: href("appointments") },
        { label: "Görüşülen lead", value: number(completed), href: href("completed") },
      ], note: "Bu ay gelen başvuruların güncel sonuçları · Hatalı formlar hariç" };
    }),
    load("machines", "machines.view", async () => {
      const groups = await db.machineAsset.groupBy({ by: ["technicalStatus"], _count: { _all: true } });
      const count = (...statuses: string[]) => groups.filter(row => !statuses.length || statuses.includes(row.technicalStatus)).reduce((sum, row) => sum + row._count._all, 0);
      return { period: "Güncel envanter", metrics: [
        { label: "Toplam makine", value: number(count()), href: "/warehouse/machines" },
        { label: "Çalışır durumda", value: number(count("WORKING")), href: "/warehouse/machines?technicalStatus=WORKING" },
        { label: "Arızalı / tamirde", value: number(count("FAULTY", "IN_REPAIR")), warning: count("FAULTY", "IN_REPAIR") > 0, href: "/warehouse/machines?technicalGroup=attention" },
        { label: "Devre dışı / emekli", value: number(count("OUT_OF_SERVICE", "RETIRED")), href: "/warehouse/machines?technicalGroup=unavailable" },
      ] };
    }),
    load("health", "operations", async () => {
      const branches = (await db.branch.findMany({ where: evaluationBranchWhere({ archivedAt: null }), select: { id: true, branchName: true, concept: true, conceptType: true } })).filter(branch => !isEvaluationExcludedHotel(branch));
      const snapshots = branches.length ? await db.branchHealthScoreSnapshot.findMany({
        where: { branchId: { in: branches.map(branch => branch.id) }, evaluationMonth: { startsWith: `${year}-` }, status: { in: ["TEST_DRAFT", "DRAFT", "APPROVED", "LOCKED", "FINALIZED"] } },
        select: { branchId: true, evaluationMonth: true, score: true, coverage: true, status: true, revision: true, updatedAt: true },
      }) : [];
      const rows = rankBranchHealth(branches, snapshots.map(row => ({ ...row, evaluationMonth: row.evaluationMonth!, score: row.score === null ? null : Number(row.score), coverage: row.coverage === null ? null : Number(row.coverage), updatedAt: row.updatedAt.toISOString() })), year, "latest");
      const scored = rows.filter(row => row.latestScore !== null);
      const healthMonth = year === 2026 ? "2026-11" : `${year}-${String(month % 2 ? month : month - 1).padStart(2, "0")}`;
      const href = (rankingFilter: string) => dashboardHref("/operations/health", { month: healthMonth, rankingFilter }, "health-ranking");
      return { period: year === 2026 ? "Kasım 2026 · Test puanları" : `${year} · Son değerlendirmeler`, metrics: [
        { label: "Son puan ortalaması", value: scored.length ? `${number(scored.reduce((sum, row) => sum + row.latestScore!, 0) / scored.length)} / 100` : "Puan bekleniyor", href: href("scored") },
        { label: "Puanı oluşan şube", value: number(scored.length), href: href("scored") },
        { label: "Veri / puan bekleyen", value: number(rows.length - scored.length), warning: rows.length > scored.length, href: href("waiting") },
      ], note: "Oteller hariç · Şube başına son kayıt · Taslaklar dahil · En az %80 veri kapsamı" };
    }),
    load("revenues", "branch_revenue", async () => {
      const groups = await db.branchRevenueRecord.groupBy({
        by: ["currency"], where: { periodType: "MONTHLY", year: month === 1 ? year - 1 : year, month: month === 1 ? 12 : month - 1, status: { in: [...VISIBLE_REVENUE_STATUSES] }, branch: withNonHotelMainBranchWhere({ archivedAt: null }) },
        _sum: { grossRevenue: true, targetRevenue: true }, _count: { _all: true },
      });
      const href = (filter: string, currency?: string) => dashboardHref("/branch-revenues", { year: month === 1 ? year - 1 : year, month: month === 1 ? 12 : month - 1, filter, all: "1", ...(currency ? { currency } : {}) }, "revenue-list");
      return { period: periodLabel(previousMonth), metrics: [
        { label: "Cirosu girilen şube", value: number(groups.reduce((sum, row) => sum + row._count._all, 0)), href: href("entered") },
        ...groups.map(row => ({ label: `Toplam ciro · ${row.currency}`, value: money(row._sum.grossRevenue ?? 0, row.currency), href: href("entered", row.currency) })),
        ...groups.filter(row => (row._sum.targetRevenue ?? 0) > 0).map(row => ({ label: `Girilen hedefler · ${row.currency}`, value: money(row._sum.targetRevenue!, row.currency), href: href("target-entered", row.currency) })),
      ], note: "Son tamamlanan ay · Taslaklar dahil · Kayıtlı cirolar · Oteller hariç" };
    }),
    load("purchases", "procurement", async () => {
      const groups = await db.purchaseOrder.groupBy({ by: ["status", "currency"], where: { status: { notIn: ["CLOSED", "CANCELLED", "RECEIVED"] } }, _count: { _all: true }, _sum: { grandTotal: true } });
      const amounts = new Map<string, number>();
      for (const row of groups) amounts.set(row.currency, (amounts.get(row.currency) ?? 0) + Number(row._sum.grandTotal ?? 0));
      return { period: "Açık satın alma siparişleri", metrics: [
        { label: "Açık sipariş", value: number(groups.reduce((sum, row) => sum + row._count._all, 0)), href: "/procurement/orders?all=1" },
        { label: "Taslak", value: number(groups.filter(row => row.status === "DRAFT").reduce((sum, row) => sum + row._count._all, 0)), href: "/procurement/orders?status=DRAFT&all=1" },
        { label: "Kısmi teslimat", value: number(groups.filter(row => row.status === "PARTIALLY_RECEIVED").reduce((sum, row) => sum + row._count._all, 0)), href: "/procurement/orders?status=PARTIALLY_RECEIVED&all=1" },
        ...[...amounts].map(([currency, amount]) => ({ label: `Sipariş toplamı · ${currency}`, value: money(amount, currency), href: dashboardHref("/procurement/orders", { currency, all: "1" }) })),
      ], note: "KDV dahil sipariş tutarı · Kalan borç veya bekleyen ürün tutarı değildir" };
    }),
    load("stock", "warehouse", async () => {
      const products = await db.product.findMany({ where: { archivedAt: null }, select: { minimumStockLevel: true, currency: true, purchasePrice: true, salePrice: true, stocks: { select: { quantity: true, availableQuantity: true } } } });
      const amounts = new Map<string, { purchase: number; sale: number }>();
      let lowStock = 0;
      let missingPrice = 0;
      for (const product of products) {
        if (product.stocks.some(stock => lowStockRow(product, stock))) lowStock++;
        const quantity = product.stocks.reduce((sum, stock) => sum + stock.quantity, 0);
        if (quantity > 0 && (product.purchasePrice <= 0 || product.salePrice <= 0)) missingPrice++;
        const amount = amounts.get(product.currency) ?? { purchase: 0, sale: 0 };
        amount.purchase += quantity * product.purchasePrice;
        amount.sale += quantity * product.salePrice;
        amounts.set(product.currency, amount);
      }
      return { period: "Güncel fiziksel stok · KDV hariç", metrics: [
        { label: "Aktif ürün", value: number(products.length), href: "/warehouse/stock#stock-list" },
        { label: "Minimum eşikte / altında", value: number(lowStock), warning: lowStock > 0, href: "/warehouse/stock?filter=low#stock-list" },
        ...[...amounts].flatMap(([currency, amount]) => [
          { label: `Alıştan değer · ${currency}`, value: money(amount.purchase, currency), href: dashboardHref("/warehouse/stock", { currency }, "stock-list") },
          { label: `Satıştan değer · ${currency}`, value: money(amount.sale, currency), href: dashboardHref("/warehouse/stock", { currency }, "stock-list") },
        ]),
      ], note: missingPrice ? `${number(missingPrice)} stoklu üründe alış veya satış fiyatı eksik; değerler eksik olabilir.` : "Stok sayfasındaki güncel ürün fiyatları · Tüm depolar · Uyarılar depo bazlı" };
    }),
  ]);
  return Object.fromEntries(entries) as Record<DashboardSummaryId, DashboardSummary | null>;
}
