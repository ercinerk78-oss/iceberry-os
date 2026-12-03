import Link from "next/link";
import { reportError as reportOperationalError } from "@/lib/error-reporting";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { emptyOnMissingSchema } from "@/lib/supply-chain-data";
import { dateTime } from "@/lib/warehouse";
import { requirePermission } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { loadSupplyComplianceReport } from "@/lib/supply-compliance-report";
import { SupplyComplianceReport, complianceStatusLabels } from "@/components/warehouse/supply-compliance-report";
import { Button } from "@/components/ui/button";
import { evaluationBranchWhere } from "@/lib/branch-evaluation-eligibility";

export const dynamic = "force-dynamic";

const statusClasses: Record<string, string> = {
  OPEN: "bg-rose-100 text-rose-800",
  ACKNOWLEDGED: "bg-amber-100 text-amber-800",
  RESOLVED: "bg-emerald-100 text-emerald-800",
  DISMISSED: "bg-slate-100 text-slate-700",
};

const severityLabels: Record<string, string> = {
  LOW: "Düşük",
  MEDIUM: "Orta",
  HIGH: "Yüksek",
  CRITICAL: "Kritik",
};

export default async function SupplyCompliancePage({ searchParams }: { searchParams: Promise<{ period?: string; q?: string; status?: string }> }) {
  const user = await requirePermission("warehouse");
  const params = await searchParams;
  const now = new Date();
  const [year, month] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  const last = new Date(Date.UTC(year, (month % 2 ? month : month - 1) - 3, 1));
  const period = params.period ?? `${last.getUTCFullYear()}-${String(last.getUTCMonth() + 1).padStart(2, "0")}`;
  const query = (params.q ?? "").trim().slice(0, 120);
  const scoped = ["FRANCHISE_MANAGER", "BRANCH_OWNER", "BRANCH_MANAGER"].includes(user.role);
  const ids = scoped ? (await prisma.branchUser.findMany({ where: { userId: user.id }, select: { branchId: true } })).map(row => row.branchId) : null;
  const canReadRevenue = hasPermissionWithOverrides(user.role, "branch_revenue", user.permissions);
  let report: Awaited<ReturnType<typeof loadSupplyComplianceReport>> | null = null;
  let reportError = "";
  if (canReadRevenue) {
    try {
      report = await prisma.$transaction(tx => loadSupplyComplianceReport(tx, period, ids, query, now), { isolationLevel: "RepeatableRead", timeout: 60_000 });
    } catch (error) {
      reportOperationalError("SUPPLY_COMPLIANCE_REPORT_FAILED", error);
      reportError = "Karşılaştırma hazırlanamadı. Dönemi ve veri bağlantısını kontrol edin.";
    }
  }
  const alerts = await emptyOnMissingSchema(
    prisma.supplyComplianceAlert.findMany({
      where: { branch: evaluationBranchWhere(ids ? { id: { in: ids } } : {}) },
      include: {
        branch: { select: { branchName: true, city: true } },
        warehouse: { select: { name: true } },
        order: { select: { orderNumber: true } },
        product: { select: { name: true, sku: true } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 100,
    }),
    "supply-compliance",
  );

  const open = alerts.filter((alert) => alert.status === "OPEN").length;
  const critical = alerts.filter((alert) => alert.severity === "CRITICAL").length;
  const resolved = alerts.filter((alert) => alert.status === "RESOLVED").length;

  return (
    <AppShell
      activeHref="/warehouse/compliance"
      eyebrow="Tedarik kontrol motoru"
      title="Tedarik Uyumsuzlukları"
    >
      <div className="space-y-5">
        {canReadRevenue ? <>
          <form className="flex flex-wrap items-end gap-3 border-b pb-4">
            <label className="text-sm font-semibold">İki aylık dönem<select name="period" defaultValue={period} className="mt-1 block h-10 rounded-lg border bg-white px-3">{Array.from({ length: Math.max(1, year - 2025 + 2) }, (_, index) => 2025 + index).flatMap(optionYear => ["Ocak–Şubat", "Mart–Nisan", "Mayıs–Haziran", "Temmuz–Ağustos", "Eylül–Ekim", "Kasım–Aralık"].map((label, index) => <option key={`${optionYear}-${index}`} value={`${optionYear}-${String(index * 2 + 1).padStart(2, "0")}`}>{label} {optionYear}</option>))}</select></label>
            <label className="min-w-0 text-sm font-semibold">Şube veya şehir<input name="q" defaultValue={query} maxLength={120} className="mt-1 block h-10 w-full rounded-lg border px-3" /></label>
            <label className="text-sm font-semibold">Karşılaştırma durumu<select name="status" defaultValue={params.status ?? ""} className="mt-1 block h-10 rounded-lg border bg-white px-3"><option value="">Tümü</option>{Object.entries(complianceStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <Button>Karşılaştır</Button>
          </form>
          <p className="text-sm text-muted-foreground">KDV dahil merkez alımı / KDV dahil şube cirosu · Hedef %27 · Fiilî sevkiyat stok çıkışları, tamamlanan iadeler düşülerek hesaplanır.</p>
          {report && report.period.year < 2027 ? <p className="text-sm text-amber-900">Geçmiş dönem karşılaştırmasıdır; 2027 öncesi sağlık puanını değiştirmez.</p> : null}
          {reportError ? <p role="alert" className="text-sm text-red-800">{reportError}</p> : null}
          {report ? <SupplyComplianceReport rows={report.rows.filter(row => !params.status || row.status === params.status)} /> : null}
        </> : <p className="text-sm text-muted-foreground">Şube ciro karşılaştırmasını görüntülemek için şube ciroları yetkisi gerekir.</p>}
        <h2 className="text-lg font-semibold">Mevcut Tedarik Uyarıları</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Metric title="Açık Uyarı" value={open} icon={<ShieldAlert className="size-5" />} />
          <Metric title="Kritik" value={critical} icon={<AlertTriangle className="size-5" />} />
          <Metric title="Çözülen" value={resolved} icon={<CheckCircle2 className="size-5" />} />
        </div>

        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-[#f1f4ef] text-xs uppercase text-[#65705f]">
                <tr>
                  {[
                    "Uyarı",
                    "Şube / Depo",
                    "Ürün",
                    "Sipariş",
                    "Önem",
                    "Durum",
                    "Tarih",
                  ].map((header) => (
                    <th key={header} className="px-4 py-3">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {alerts.map((alert) => (
                  <tr key={alert.id}>
                    <td className="px-4 py-4">
                      <p className="font-semibold">{alert.title}</p>
                      <p className="mt-1 max-w-md text-xs text-[#65705f]">{alert.description}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p>{alert.branch?.branchName ?? alert.warehouse?.name ?? "Merkez"}</p>
                      <p className="text-xs text-[#65705f]">{alert.branch?.city ?? "Depo"}</p>
                    </td>
                    <td className="px-4 py-4">
                      {alert.product ? (
                        <>
                          <p>{alert.product.name}</p>
                          <p className="text-xs text-[#65705f]">{alert.product.sku}</p>
                        </>
                      ) : (
                        "Genel"
                      )}
                    </td>
                    <td className="px-4 py-4">
                      {alert.order ? (
                        <Link className="font-medium hover:underline" href={`/orders/admin/${alert.orderId}`}>
                          {alert.order.orderNumber}
                        </Link>
                      ) : (
                        "Yok"
                      )}
                    </td>
                    <td className="px-4 py-4">{severityLabels[alert.severity] ?? alert.severity}</td>
                    <td className="px-4 py-4">
                      <Badge className={statusClasses[alert.status] ?? "bg-slate-100 text-slate-700"}>
                        {{ OPEN: "Açık", ACKNOWLEDGED: "İnceleniyor", RESOLVED: "Çözüldü", DISMISSED: "Kapatıldı" }[alert.status] ?? "İnceleniyor"}
                      </Badge>
                    </td>
                    <td className="px-4 py-4">{dateTime(alert.createdAt)}</td>
                  </tr>
                ))}
                {!alerts.length ? (
                  <tr>
                    <td colSpan={7} className="p-12 text-center text-[#65705f]">
                      Aktif tedarik uyumsuzluğu bulunmuyor.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}

function Metric({
  title,
  value,
  icon,
}: {
  title: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <Card className="flex items-center justify-between p-4 shadow-none">
      <div>
        <p className="text-sm text-[#65705f]">{title}</p>
        <p className="text-2xl font-semibold">{value}</p>
      </div>
      <div className="rounded-lg bg-[#edf7e7] p-3 text-[#497b2f]">{icon}</div>
    </Card>
  );
}
