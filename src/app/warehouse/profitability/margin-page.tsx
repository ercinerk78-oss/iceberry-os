import Link from "next/link";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { MarginSnapshotButton } from "@/components/warehouse/margin-snapshot-button";
import { ProductMarginTable } from "@/components/warehouse/product-margin-table";
import { requirePermission } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { loadMarginStocks } from "@/lib/product-margin-service";
import { marginMonth, filterMarginRows } from "@/lib/product-margin";
import { MonthlySalesMargin } from "./monthly-sales-margin";
import { Download } from "lucide-react";
import { MonthlyMargin } from "./monthly-margin";

export type MarginPageParams = { tab?: string; basis?: string; tax?: string; warehouse?: string; q?: string; from?: string; to?: string; snapshot?: string; year?: string; month?: string };
const inputClass = "mt-1 block h-10 w-full max-w-full rounded-md border bg-white px-3";
export async function ProductMarginPage({ searchParams, basePath, permission, defaultTab = "current" }: { searchParams: Promise<MarginPageParams>; basePath: string; permission: "warehouse" | "procurement"; defaultTab?: "current" | "sales" }) {
  const user = await requirePermission(permission);
  const params = await searchParams;
  const now = new Date(), currentMonth = marginMonth(now), currentYear = Number(currentMonth.slice(0, 4));
  const tab = ["current", "monthly", "sales"].includes(params.tab ?? "") ? params.tab! : defaultTab;
  const basis = params.basis === "average" ? "average" : "catalog", includeVat = params.tax === "included";
  const month = (value: string | undefined, fallback: string) => value && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value) ? value : fallback;
  const from = month(params.from, `${currentYear}-01`), to = month(params.to, currentMonth);
  const requestedYear = Number(params.year), year = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= currentYear ? requestedYear : currentYear;
  const salesMonth = month(params.month, `${year}-${currentMonth.slice(5)}`);
  const warehouses = await prisma.warehouse.findMany({ where: { isActive: true, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const warehouseId = params.warehouse ?? "";
  const href = (value: string) => `${basePath}?${new URLSearchParams({ tab: value, basis, tax: includeVat ? "included" : "excluded", warehouse: warehouseId, from, to, q: params.q ?? "", year: String(year), month: salesMonth })}`;
  const exportHref = `${permission === "procurement" ? "/procurement" : "/warehouse"}/product-margins/export?${new URLSearchParams({ basis, tax: includeVat ? "included" : "excluded", warehouse: warehouseId, q: params.q ?? "" })}`;
  const stocks = tab === "current" ? await prisma.$transaction(tx => loadMarginStocks(tx), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 }) : [];
  return <AppShell activeHref={basePath} eyebrow={permission === "procurement" ? "Satın alma" : "Depo ve lojistik"} title="Ürün Kâr Marj Analizi"><div className="min-w-0 space-y-5">
    <nav aria-label="Marj analizi sekmeleri" className="flex flex-wrap gap-2 border-b pb-3">{[["current", "Güncel Stok Marjı"], ["monthly", "Stok Marjı Arşivi"], ["sales", "Aylık Satış Marjı"]].map(([value, label]) => <Button key={value} asChild variant={tab === value ? "default" : "outline"}><Link aria-current={tab === value ? "page" : undefined} href={href(value)}>{label}</Link></Button>)}</nav>
    <form className="flex flex-wrap items-end gap-3"><input type="hidden" name="tab" value={tab} />
      <label className="min-w-0 text-sm font-semibold">Depo<select name="warehouse" defaultValue={warehouseId} className={inputClass}><option value="">Tüm Depolar</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      {tab !== "sales" ? <><label className="min-w-0 text-sm font-semibold">Maliyet Esası<select name="basis" defaultValue={basis} className={inputClass}><option value="catalog">Güncel alış fiyatı</option><option value="average">Kayıtlı ortalama stok maliyeti</option></select></label><label className="text-sm font-semibold">Tutarlar<select name="tax" defaultValue={includeVat ? "included" : "excluded"} className={inputClass}><option value="excluded">KDV hariç</option><option value="included">KDV dahil</option></select></label></> : <label className="text-sm font-semibold">Satış Ayı<input type="month" name="month" required defaultValue={salesMonth} className={inputClass} /></label>}
      <label className="min-w-0 text-sm font-semibold">Ürün Adı<input name="q" defaultValue={params.q} className={inputClass} placeholder="Ürün ara" /></label>
      {tab === "monthly" ? <><label className="text-sm font-semibold">İlk Ay<input name="from" type="month" required defaultValue={from} className={inputClass} /></label><label className="text-sm font-semibold">Son Ay<input name="to" type="month" required defaultValue={to} className={inputClass} /></label></> : null}<Button type="submit" variant="outline">Filtrele</Button>
    </form>
    {tab === "current" ? <><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Güncel fiziksel stok · {now.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} · Marjlar KDV hariç satış değeri üzerinden hesaplanır.</p><div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href={exportHref}><Download className="size-4" />Excel İndir</a></Button>{hasPermissionWithOverrides(user.role, "stock_manage", user.permissions) ? <MarginSnapshotButton submissionId={randomUUID()} /> : null}</div></div><ProductMarginTable rows={filterMarginRows(stocks, warehouseId, params.q ?? "")} basis={basis} includeVat={includeVat} /></> : null}
    {tab === "monthly" ? <MonthlyMargin basePath={basePath} from={from} to={to} snapshotId={params.snapshot} basis={basis} includeVat={includeVat} warehouseId={warehouseId} query={params.q ?? ""} /> : null}
    {tab === "sales" ? <MonthlySalesMargin month={salesMonth} warehouseId={warehouseId} query={params.q ?? ""} /> : null}
  </div></AppShell>;
}
