"use client";

import Link from "next/link";
import { useState } from "react";
import { rankBranchHealth, type HealthRankingSnapshot } from "@/lib/operations/health-ranking";
import { filterHealthRanking } from "@/lib/dashboard-drilldown";

const scoreLabel = (score: number | null) => score == null ? "Veri bekleniyor" : score.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function HealthRanking({ branches, snapshots, defaultYear, defaultFilter = "" }: { branches: { id: string; branchName: string }[]; snapshots: HealthRankingSnapshot[]; defaultYear: number; defaultFilter?: string }) {
  const [year, setYear] = useState(defaultYear);
  const [sort, setSort] = useState<"latest" | "annual">("latest");
  const [filter, setFilter] = useState(defaultFilter);
  const years = [...new Set([2026, 2027, defaultYear, ...snapshots.map(row => Number(row.evaluationMonth.slice(0, 4)))])].sort((a, b) => b - a);
  const allRows = rankBranchHealth(branches, snapshots, year, sort);
  const rows = filterHealthRanking(allRows, filter);
  return <section id="health-ranking" className="min-w-0 scroll-mt-28 space-y-4 border-b pb-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h2 className="text-lg font-semibold">Şube Sağlık Sıralaması</h2>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">Değerlendirme yılı<select aria-label="Sıralama yılı" value={year} onChange={event => setYear(Number(event.target.value))} className="mt-1 block h-10 rounded-md border bg-white px-3">{years.map(value => <option key={value} value={value}>{value}{value === 2026 ? " · Kasım denemesi" : ""}</option>)}</select></label>
        <label className="text-sm">Sıralama<select aria-label="Sağlık puanı sıralaması" value={sort} onChange={event => setSort(event.target.value as "latest" | "annual")} className="mt-1 block h-10 max-w-full rounded-md border bg-white px-3"><option value="latest">Son değerlendirme puanı</option><option value="annual">Yıllık ortalama sağlık puanı</option></select></label>
        <label className="text-sm">Puan durumu<select aria-label="Sağlık puanı filtresi" value={filter} onChange={event => setFilter(event.target.value)} className="mt-1 block h-10 rounded-md border bg-white px-3"><option value="">Tüm şubeler</option><option value="scored">Son puanı oluşanlar</option><option value="waiting">Veri / puan bekleyenler</option></select></label>
      </div>
    </div>
    <p className="text-sm text-muted-foreground">Gösterilen şube: {rows.length} / {allRows.length}</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="border-b bg-muted/40"><tr>{["Sıra", "Şube", "Son dönem", "Son puan", "Yıllık ortalama", "Hesaplanan dönem", "İşlem"].map(title => <th key={title} className="whitespace-nowrap p-3 font-semibold">{title}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={row.id} className="border-b"><td className="p-3">{(sort === "annual" ? row.annualScore : row.latestScore) == null ? "—" : index + 1}</td><td className="min-w-40 p-3 font-medium">{row.branchName}</td><td className="whitespace-nowrap p-3">{row.latestMonth ?? "—"}</td><td className="whitespace-nowrap p-3">{scoreLabel(row.latestScore)}</td><td className="whitespace-nowrap p-3">{scoreLabel(row.annualScore)}</td><td className="p-3">{row.periodCount}</td><td className="p-3"><Link className="font-medium underline underline-offset-4" href={`/operations/health?branchId=${encodeURIComponent(row.id)}&month=${row.latestMonth ?? (year === 2026 ? "2026-11" : `${year}-01`)}`}>İncele</Link></td></tr>)}</tbody>
    </table></div>
    {!rows.length ? <p className="text-sm text-muted-foreground">Görüntülenebilecek şube bulunmuyor.</p> : null}
  </section>;
}
