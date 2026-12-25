import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, ClipboardList, HeartPulse, Package, Settings2, Store } from "lucide-react";
import type { DashboardSummary, DashboardSummaryId } from "@/lib/manager-dashboard-summaries";

const icons = { reports: ChartNoAxesCombined, machines: Settings2, health: HeartPulse, revenues: Store, purchases: ClipboardList, stock: Package };

export function ManagerSummaryCard({ link, summary }: { link: { id: DashboardSummaryId; title: string; href: string }; summary: DashboardSummary | null }) {
  const Icon = icons[link.id];
  return <article data-dashboard-summary className="flex min-w-0 flex-col gap-4 rounded-lg border border-[#dfe7ed] bg-white p-5">
    <Link href={link.href} className="group flex min-w-0 items-center gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-[#008fc9]"><span data-dashboard-icon className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#eaf6fc] text-[#0077ac]"><Icon className="size-5" /></span><h2 className="min-w-0 flex-1 break-words text-base font-semibold">{link.title}</h2><ArrowUpRight className="size-4 shrink-0 text-[#6a7884] group-hover:text-[#0077ac]" /></Link>
    {summary ? <><p className="text-xs font-semibold text-[#526371]">{summary.period}</p><dl className="space-y-3">{summary.metrics.map(metric => <div key={metric.label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-[#edf1f5] pb-2 text-sm"><dt className="text-[#526371]">{metric.label}</dt><dd className={`min-w-0 break-words font-semibold tabular-nums ${metric.warning ? "text-rose-700" : "text-[#26333d]"}`}><Link href={metric.href ?? link.href} aria-label={`${link.title}: ${metric.label} (${metric.value})`} className="inline-block min-h-8 rounded-sm py-1 underline decoration-current/30 underline-offset-4 hover:text-[#0077ac] focus-visible:outline-2 focus-visible:outline-[#008fc9]">{metric.value}</Link></dd></div>)}</dl>{summary.note ? <p className="mt-auto text-xs leading-relaxed text-[#526371]">{summary.note}</p> : null}</> : <p role="status" className="text-sm text-amber-900">Özet yüklenemedi. Ayrıntıları açabilir veya paneli yenileyebilirsiniz.</p>}
  </article>;
}
