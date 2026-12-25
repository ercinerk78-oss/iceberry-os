import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Download, LineChart, Search } from "lucide-react";
import type { Prisma } from "@prisma/client";

import { approveRevenue, lockRevenue, rejectRevenue } from "@/app/branch-revenues/actions";
import { AppShell } from "@/components/app-shell";
import { BranchRevenueEditForm } from "@/components/branch-revenues/branch-revenue-edit-form";
import { BranchRevenueForm } from "@/components/branch-revenues/branch-revenue-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { accessibleBranchIds } from "@/lib/branch-access";
import { visibleMainBranchConceptWhere, withNonHotelMainBranchWhere } from "@/lib/branch-visibility";
import {
  REVENUE_STATUS_LABELS,
  REVENUE_CURRENCIES,
  VISIBLE_REVENUE_STATUSES,
  formatMoney,
  formatPercent,
  percentChange,
  previousMonth,
  realizationRate,
} from "@/lib/branch-revenue";
import { safeFindBranchRevenueRecords, type BranchRevenueRecordWithUser } from "@/lib/branch-revenue-data";
import { branchConceptLabel } from "@/lib/branch-concepts";
import { BRANCH_STATUSES } from "@/lib/franchise";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
type RevenueBranch = {
  id: string;
  branchName: string;
  city: string;
  concept: string;
  conceptRelation?: { name: string } | null;
  status: string;
};
type RevenueRowData = {
  branch: RevenueBranch;
  current?: BranchRevenueRecordWithUser;
  previous?: BranchRevenueRecordWithUser;
  actual: number;
  previousActual: number;
  change: number;
  changeRate: number;
  targetRate: number | null;
};

const get = (params: Params, key: string) => (typeof params[key] === "string" ? params[key] : "");
const visibleRevenueStatuses: string[] = [...VISIBLE_REVENUE_STATUSES];

export default async function BranchRevenuesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const now = new Date();
  const defaultPeriod = previousMonth(now.getFullYear(), now.getMonth() + 1);
  const year = Number(get(params, "year") || defaultPeriod.year);
  const month = Number(get(params, "month") || defaultPeriod.month);
  const q = get(params, "q");
  const city = get(params, "city");
  const concept = get(params, "concept");
  const status = get(params, "status");
  const filter = get(params, "filter");
  const currency = REVENUE_CURRENCIES.find(value => value === get(params, "currency")) ?? "";
  const branchIds = await accessibleBranchIds();
  const prev = previousMonth(year, month);
  const branchAnd: Prisma.BranchWhereInput[] = [];
  if (q) branchAnd.push({ OR: [{ branchName: { contains: q } }, { city: { contains: q } }] });
  if (concept) branchAnd.push({ OR: [{ conceptId: concept }, { concept }] });
  const branchWhere = withNonHotelMainBranchWhere({
    archivedAt: null,
    ...(branchIds ? { id: { in: branchIds } } : {}),
    ...(city ? { city } : {}),
    ...(status ? { status } : {}),
  }, branchAnd);

  const [branches, currentRecords, previousRecords, yearRecords, cities, concepts] = await Promise.all([
    prisma.branch.findMany({
      where: branchWhere,
      select: {
        id: true,
        branchName: true,
        city: true,
        concept: true,
        conceptRelation: { select: { name: true } },
        status: true,
      },
      orderBy: { branchName: "asc" },
      take: get(params, "all") === "1" ? undefined : 200,
    }),
    safeFindBranchRevenueRecords({
      where: { periodType: "MONTHLY", year, month, branch: branchWhere, ...(currency ? { currency } : {}) },
      include: { enteredBy: { select: { name: true } } },
    }),
    safeFindBranchRevenueRecords({
      where: { periodType: "MONTHLY", year: prev.year, month: prev.month, branch: branchWhere, ...(currency ? { currency } : {}) },
      include: { enteredBy: { select: { name: true } } },
    }),
    safeFindBranchRevenueRecords({
      where: { periodType: "MONTHLY", year, branch: branchWhere, status: { in: visibleRevenueStatuses }, ...(currency ? { currency } : {}) },
      include: { enteredBy: { select: { name: true } } },
      orderBy: { periodStart: "asc" },
    }),
    prisma.branch.findMany({ where: withNonHotelMainBranchWhere({ archivedAt: null }), select: { city: true }, distinct: ["city"], orderBy: { city: "asc" } }),
    prisma.branchConcept.findMany({ where: visibleMainBranchConceptWhere, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);

  const currentByBranch = new Map(currentRecords.map((record) => [record.branchId, record]));
  const previousByBranch = new Map(previousRecords.map((record) => [record.branchId, record]));
  const rows = branches.map((branch) => {
    const current = currentByBranch.get(branch.id);
    const previous = previousByBranch.get(branch.id);
    const actual = current && visibleRevenueStatuses.includes(current.status) ? current.grossRevenue : 0;
    const previousActual = previous && visibleRevenueStatuses.includes(previous.status) ? previous.grossRevenue : 0;
    const change = actual - previousActual;
    const targetRate = realizationRate(actual, current?.targetRevenue);

    return { branch, current, previous, actual, previousActual, change, changeRate: percentChange(actual, previousActual), targetRate };
  }).filter((row) => {
    const hasCurrentRevenue = hasVisibleCurrentRevenue(row);
    if (filter === "entered") return hasCurrentRevenue;
    if (filter === "target-entered") return hasCurrentRevenue && (row.current?.targetRevenue ?? 0) > 0;
    if (filter === "missing") return !hasCurrentRevenue;
    if (filter === "target-met") return hasCurrentRevenue && row.targetRate != null && row.targetRate >= 100;
    if (filter === "target-missed") return hasCurrentRevenue && row.current?.targetRevenue && (row.targetRate ?? 0) < 100;
    if (filter === "increased") return row.change > 0;
    if (filter === "decreased") return row.change < 0;
    return true;
  });

  const finalCurrent = currentRecords.filter((record) => visibleRevenueStatuses.includes(record.status));
  const finalCurrentBranchIds = new Set(finalCurrent.map((record) => record.branchId));
  const totalsByCurrency = groupTotal(finalCurrent);
  const avgByCurrency = groupAverage(finalCurrent);
  const rowsWithCurrentRevenue = rows.filter(hasVisibleCurrentRevenue);
  const best = [...rowsWithCurrentRevenue].sort((a, b) => b.actual - a.actual)[0];
  const worst = [...rowsWithCurrentRevenue].sort((a, b) => a.actual - b.actual)[0];
  const previousTotalByCurrency = groupTotal(previousRecords.filter((record) => visibleRevenueStatuses.includes(record.status) && finalCurrentBranchIds.has(record.branchId)));
  const targetMet = rowsWithCurrentRevenue.filter((row) => row.targetRate != null && row.targetRate >= 100).length;
  const targetMissed = rowsWithCurrentRevenue.filter((row) => row.current?.targetRevenue && (row.targetRate ?? 0) < 100).length;
  const missing = rows.filter((row) => !hasVisibleCurrentRevenue(row)).length;
  const monthlyTotals = Array.from({ length: 12 }, (_, index) => {
    const monthNo = index + 1;
    const records = yearRecords.filter((record) => record.month === monthNo);
    const total = records.reduce((sum, record) => sum + Number(record.grossRevenue || 0), 0);
    const currencyTotals = groupTotal(records);

    return { label: String(monthNo).padStart(2, "0"), monthNo, total, currencyTotals };
  });
  const maxBar = Math.max(1, ...rows.map((row) => row.actual));
  const maxLine = Math.max(1, ...monthlyTotals.map((item) => item.total));

  return (
    <AppShell activeHref="/branch-revenues" eyebrow="Şube performansı" title="Şube Ciroları">
      <div className="space-y-5">
        <Card className="p-4 shadow-none">
          <form className="grid gap-3 md:grid-cols-3 xl:grid-cols-8">
            {get(params, "all") === "1" ? <input type="hidden" name="all" value="1" /> : null}
            <label className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 size-4" />
              <input name="q" defaultValue={q} placeholder="Şube, kod veya şehir ara" className="h-10 w-full rounded-lg border pl-9 pr-3" />
            </label>
            <input name="year" type="number" defaultValue={year} className="h-10 rounded-lg border px-3" />
            <select name="month" defaultValue={month} className="h-10 rounded-lg border px-3">
              {Array.from({ length: 12 }, (_, index) => index + 1).map((item) => <option key={item} value={item}>{item}. Ay</option>)}
            </select>
            <Select name="city" current={city} first="Tüm şehirler" options={cities.map((item) => [item.city, item.city])} />
            <Select name="concept" current={concept} first="Tüm konseptler" options={concepts.map((item) => [item.id, item.name])} />
            <Select name="status" current={status} first="Tüm durumlar" options={Object.entries(BRANCH_STATUSES)} />
            <Select name="filter" current={filter} first="Performans filtresi" options={[["entered", "Cirosu girilen"], ["target-entered", "Hedefi girilen"], ["missing", "Veri girişi eksik"], ["target-met", "Hedefe ulaşan"], ["target-missed", "Hedef altında"], ["increased", "Ciro artan"], ["decreased", "Ciro düşen"]]} />
            <Select name="currency" current={currency} first="Tüm para birimleri" options={REVENUE_CURRENCIES.map(value => [value, value])} />
            <div className="flex gap-2 md:col-span-3 xl:col-span-8">
              <Button>Filtrele</Button>
              <Button asChild type="button" variant="outline"><Link href="/branch-revenues">Temizle</Link></Button>
              <Button type="button" variant="outline"><Download /> Excel Altyapısı</Button>
            </div>
          </form>
        </Card>

        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Metric title="Toplam Ciro" value={moneyList(totalsByCurrency)} />
          <Metric title="Ortalama Şube Cirosu" value={moneyList(avgByCurrency)} />
          <Metric title="En Yüksek Ciro" value={best?.current ? `${best.branch.branchName} · ${formatMoney(best.actual, best.current.currency)}` : "—"} />
          <Metric title="En Düşük Ciro" value={worst?.current ? `${worst.branch.branchName} · ${formatMoney(worst.actual, worst.current.currency)}` : "—"} />
          <Metric title="Önceki Döneme Göre Büyüme" value={growthList(totalsByCurrency, previousTotalByCurrency)} />
          <Metric title="Hedefe Ulaşan" value={targetMet} />
          <Metric title="Hedef Altında" value={targetMissed} />
          <Metric title="Ciro Verisi Eksik" value={missing} />
        </section>

        <section className="grid gap-4 xl:grid-cols-2">
          <Card className="shadow-none">
            <CardHeader><CardTitle className="flex items-center gap-2"><LineChart className="size-5" /> Şube Bazlı Ciro Karşılaştırması</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {rows.slice(0, 12).map((row) => (
                <div key={row.branch.id} className="grid gap-1">
                  <div className="flex justify-between text-sm"><span>{row.branch.branchName}</span><strong>{row.current ? formatMoney(row.actual, row.current.currency) : "Veri yok"}</strong></div>
                  <div className="h-3 rounded bg-[#edf0e9]"><div className="h-3 rounded bg-[#6fbe44]" style={{ width: `${Math.max(3, (row.actual / maxBar) * 100)}%` }} /></div>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card className="shadow-none">
            <CardHeader><CardTitle>Aylık Toplam Ciro Eğrisi</CardTitle></CardHeader>
            <CardContent>
              <MonthlyRevenueChart items={monthlyTotals} maxTotal={maxLine} />
            </CardContent>
          </Card>
        </section>

        <Card className="relative z-10 overflow-visible shadow-none">
          <CardHeader><CardTitle>Manuel Ciro Girişi</CardTitle></CardHeader>
          <CardContent>
            <BranchRevenueForm branches={branches} year={year} month={month} />
          </CardContent>
        </Card>

        <section id="revenue-list" className="scroll-mt-28"><p className="mb-3 text-sm">Gösterilen şube: {rows.length}</p><RevenueTable rows={rows} branches={branches} /></section>
      </div>
    </AppShell>
  );
}

function RevenueTable({ rows, branches }: { rows: RevenueRowData[]; branches: RevenueBranch[] }) {
  return (
    <Card className="overflow-hidden shadow-none">
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[1080px] text-left text-sm">
          <thead className="bg-[#f8faf6] text-xs uppercase text-[#65705f]">
            <tr>{["Şube", "Şehir", "Konsept", "Ciro", "Önceki", "Değişim", "Oran", "Hedef", "Hedef Oranı", "Günlük Ort.", "Son Giriş", "İşlem"].map((header) => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => <RevenueRow key={row.branch.id} row={row} branches={branches} />)}
          </tbody>
          <tfoot className="border-t-2 border-[#17201b] bg-[#f8faf6]">
            <RevenueTotalRow rows={rows} />
          </tfoot>
        </table>
      </div>
      <div className="grid gap-3 p-3 lg:hidden">
        {rows.map((row) => (
          <div key={row.branch.id} className="rounded-lg border border-[#edf0e9] bg-[#f8faf6] p-4">
            <div className="flex justify-between gap-3"><b>{row.branch.branchName}</b><Badge>{row.current ? REVENUE_STATUS_LABELS[row.current.status as keyof typeof REVENUE_STATUS_LABELS] : "Veri yok"}</Badge></div>
            <p className="mt-3 text-xl font-semibold">{row.current ? formatMoney(row.actual, row.current.currency) : "—"}</p>
            <p className="text-sm text-[#65705f]">Değişim {formatPercent(row.changeRate)} · Hedef {formatPercent(row.targetRate)}</p>
          </div>
        ))}
        <RevenueTotalCard rows={rows} />
      </div>
    </Card>
  );
}

function RevenueTotalRow({ rows }: { rows: RevenueRowData[] }) {
  const totals = revenueTotals(rows);
  const trendIcon = totals.overallChange >= 0 ? <ArrowUpRight className="size-4 text-emerald-700" /> : <ArrowDownRight className="size-4 text-rose-700" />;

  return (
    <tr className="font-semibold">
      <td className="px-4 py-4">Tüm Türkiye</td>
      <td className="px-4 py-4">Tüm şehirler</td>
      <td className="px-4 py-4">Tüm konseptler</td>
      <td className="px-4 py-4">{moneyList(totals.actual)}</td>
      <td className="px-4 py-4">{moneyList(totals.previous)}</td>
      <td className="px-4 py-4">{moneyList(totals.change)}</td>
      <td className="px-4 py-4"><span className="inline-flex items-center gap-1">{trendIcon}{percentList(totals.changeRate)}</span></td>
      <td className="px-4 py-4">{moneyList(totals.target)}</td>
      <td className="px-4 py-4">{percentList(totals.targetRate)}</td>
      <td className="px-4 py-4">{moneyList(totals.dailyAverage)}</td>
      <td className="px-4 py-4">Seçili dönem</td>
      <td className="px-4 py-4">—</td>
    </tr>
  );
}

function RevenueTotalCard({ rows }: { rows: RevenueRowData[] }) {
  const totals = revenueTotals(rows);

  return (
    <div className="rounded-lg border-2 border-[#17201b] bg-white p-4">
      <div className="flex justify-between gap-3"><b>Tüm Türkiye</b><Badge>{rows.filter(hasVisibleCurrentRevenue).length} şube</Badge></div>
      <div className="mt-3 text-xl font-semibold">{moneyList(totals.actual)}</div>
      <p className="mt-2 text-sm text-[#65705f]">Değişim {percentList(totals.changeRate)} · Hedef {percentList(totals.targetRate)}</p>
      <p className="mt-1 text-sm text-[#65705f]">Günlük ortalama {moneyList(totals.dailyAverage)}</p>
    </div>
  );
}

function RevenueRow({ row, branches }: { row: RevenueRowData; branches: RevenueBranch[] }) {
  const current = row.current;
  const days = current ? Math.max(1, Math.ceil((current.periodEnd.getTime() - current.periodStart.getTime()) / 86400000) + 1) : 1;
  const trendIcon = row.change >= 0 ? <ArrowUpRight className="size-4 text-emerald-700" /> : <ArrowDownRight className="size-4 text-rose-700" />;

  return (
    <tr>
      <td className="px-4 py-4 font-semibold"><Link href={`/branches/${row.branch.id}?tab=${encodeURIComponent("KPI ve Performans")}`} className="underline">{row.branch.branchName}</Link></td>
      <td className="px-4 py-4">{row.branch.city}</td>
      <td className="px-4 py-4">{branchConceptLabel(row.branch.conceptRelation, row.branch.concept)}</td>
      <td className="px-4 py-4">{current ? formatMoney(row.actual, current.currency) : "—"}</td>
      <td className="px-4 py-4">{row.previous ? formatMoney(row.previousActual, row.previous.currency) : "—"}</td>
      <td className="px-4 py-4">{current ? formatMoney(row.change, current.currency) : "—"}</td>
      <td className="px-4 py-4"><span className="inline-flex items-center gap-1">{trendIcon}{formatPercent(row.changeRate)}</span></td>
      <td className="px-4 py-4">{current ? formatMoney(current.targetRevenue, current.currency) : "—"}</td>
      <td className="px-4 py-4">{formatPercent(row.targetRate)}</td>
      <td className="px-4 py-4">{current ? formatMoney(row.actual / days, current.currency) : "—"}</td>
      <td className="px-4 py-4">{current ? new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" }).format(current.updatedAt) : "—"}</td>
      <td className="px-4 py-4">
        {current ? (
          <div className="flex flex-wrap gap-1">
            {current.status === "SUBMITTED" ? <form action={approveRevenue.bind(null, current.id)}><Button size="sm" variant="outline">Onayla</Button></form> : null}
            {current.status === "SUBMITTED" ? <form action={rejectRevenue.bind(null, current.id)} className="flex gap-1"><input name="rejectionReason" placeholder="Ret nedeni" className="h-7 w-28 rounded border px-2 text-xs" /><Button size="sm" variant="outline">Reddet</Button></form> : null}
            {current.status === "APPROVED" ? <form action={lockRevenue.bind(null, current.id)}><Button size="sm" variant="outline">Kilitle</Button></form> : null}
            <details className="w-full">
              <summary className="cursor-pointer rounded border px-2 py-1 text-xs font-medium hover:bg-[#f8faf6]">Düzelt</summary>
              <BranchRevenueEditForm record={current} branches={branches} />
            </details>
          </div>
        ) : "—"}
      </td>
    </tr>
  );
}

function Metric({ title, value }: { title: string; value: ReactNode }) {
  return (
    <Card className="shadow-none">
      <CardContent className="p-4">
        <p className="text-sm text-[#65705f]">{title}</p>
        <div className="mt-2 text-xl font-semibold">{value}</div>
      </CardContent>
    </Card>
  );
}

function Select({ name, current, first, options }: { name: string; current: string | number; first: string; options: string[][] }) {
  return (
    <select name={name} defaultValue={current} aria-label={name} className="h-10 rounded-lg border px-3">
      {first ? <option value="">{first}</option> : null}
      {options.map(([value, optionLabel]) => <option key={value} value={value}>{optionLabel}</option>)}
    </select>
  );
}

function groupTotal(records: BranchRevenueRecordWithUser[]) {
  return records.reduce<Record<string, number>>((acc, record) => {
    acc[record.currency] = (acc[record.currency] ?? 0) + record.grossRevenue;
    return acc;
  }, {});
}

function MonthlyRevenueChart({
  items,
  maxTotal,
}: {
  items: { label: string; monthNo: number; total: number; currencyTotals: Record<string, number> }[];
  maxTotal: number;
}) {
  return (
    <div className="rounded-lg border border-[#dfe4dc] bg-[#fbfcf9] p-4">
      <div className="flex h-56 items-end gap-2 border-b border-l border-[#dfe4dc] px-2 pt-8">
        {items.map((item) => {
          const barPercent = item.total > 0 ? Math.max(3, (item.total / maxTotal) * 100) : 0;
          const valueText = moneyText(item.currencyTotals);

          return (
            <div key={item.label} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
              <button
                type="button"
                title={`${item.monthNo}. ay: ${valueText}`}
                aria-label={`${item.monthNo}. ay toplam ciro ${valueText}`}
                className="relative flex h-full w-full items-end rounded-t outline-none focus-visible:ring-2 focus-visible:ring-[#6fbe44]"
              >
                <span
                  className="w-full rounded-t bg-[#17201b] transition-all group-hover:bg-[#6fbe44] group-focus-within:bg-[#6fbe44]"
                  style={{ height: `${barPercent}%` }}
                />
              </button>
              <span className="text-xs text-[#65705f]">{item.label}</span>
              <span className="pointer-events-none absolute bottom-[calc(100%+0.5rem)] left-1/2 z-10 hidden min-w-max -translate-x-1/2 rounded-lg border border-[#dfe4dc] bg-white px-3 py-2 text-xs font-semibold text-[#17201b] shadow-lg group-hover:block group-focus-within:block">
                {valueText}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-[#65705f]">Ayın üzerine gelince veya dokununca toplam ciro görünür.</p>
    </div>
  );
}

function groupAverage(records: BranchRevenueRecordWithUser[]) {
  const totals = groupTotal(records);
  const counts = records.reduce<Record<string, number>>((acc, record) => {
    acc[record.currency] = (acc[record.currency] ?? 0) + 1;
    return acc;
  }, {});

  return Object.fromEntries(Object.entries(totals).map(([currency, total]) => [currency, total / Math.max(1, counts[currency] ?? 0)]));
}

function hasVisibleCurrentRevenue(row: RevenueRowData) {
  return !!row.current && visibleRevenueStatuses.includes(row.current.status);
}

function revenueTotals(rows: RevenueRowData[]) {
  const rowsWithCurrentRevenue = rows.filter(hasVisibleCurrentRevenue);
  const totals = rowsWithCurrentRevenue.reduce(
    (acc, row) => {
      const currency = row.current?.currency ?? "TRY";
      const days = row.current ? Math.max(1, Math.ceil((row.current.periodEnd.getTime() - row.current.periodStart.getTime()) / 86400000) + 1) : 1;
      const target = row.current?.targetRevenue ?? 0;

      acc.actual[currency] = (acc.actual[currency] ?? 0) + row.actual;
      acc.previous[currency] = (acc.previous[currency] ?? 0) + row.previousActual;
      acc.change[currency] = (acc.change[currency] ?? 0) + row.change;
      acc.target[currency] = (acc.target[currency] ?? 0) + target;
      acc.dailyAverage[currency] = (acc.dailyAverage[currency] ?? 0) + (row.current ? row.actual / days : 0);
      acc.overallChange += row.change;

      return acc;
    },
    {
      actual: {} as Record<string, number>,
      previous: {} as Record<string, number>,
      change: {} as Record<string, number>,
      target: {} as Record<string, number>,
      dailyAverage: {} as Record<string, number>,
      changeRate: {} as Record<string, number>,
      targetRate: {} as Record<string, number | null>,
      overallChange: 0,
    },
  );

  for (const currency of Array.from(new Set([...Object.keys(totals.actual), ...Object.keys(totals.previous), ...Object.keys(totals.target)]))) {
    totals.changeRate[currency] = percentChange(totals.actual[currency] ?? 0, totals.previous[currency] ?? 0);
    totals.targetRate[currency] = realizationRate(totals.actual[currency] ?? 0, totals.target[currency] ?? 0);
  }

  return totals;
}

function moneyList(values: Record<string, number>) {
  const entries = Object.entries(values);
  if (!entries.length) return "—";

  return <div className="space-y-1">{entries.map(([currency, value]) => <p key={currency}>{formatMoney(value, currency)}</p>)}</div>;
}

function moneyText(values: Record<string, number>) {
  const entries = Object.entries(values);
  if (!entries.length) return "Veri yok";

  return entries.map(([currency, value]) => formatMoney(value, currency)).join(" / ");
}

function percentList(values: Record<string, number | null>) {
  const entries = Object.entries(values);
  if (!entries.length) return "â€”";

  return <div className="space-y-1">{entries.map(([currency, value]) => <p key={currency}>{currency}: {formatPercent(value)}</p>)}</div>;
}

function growthList(current: Record<string, number>, previous: Record<string, number>) {
  const currencies = Array.from(new Set([...Object.keys(current), ...Object.keys(previous)]));
  if (!currencies.length) return "—";

  return <div className="space-y-1">{currencies.map((currency) => <p key={currency}>{currency}: {formatPercent(percentChange(current[currency] ?? 0, previous[currency] ?? 0))}</p>)}</div>;
}
