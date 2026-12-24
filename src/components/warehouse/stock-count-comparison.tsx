"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import type { compareStockCount, StockComparisonStatus } from "@/lib/stock-count-comparison";

const labels: Record<StockComparisonStatus, string> = { MATCH: "Eşit", MORE: "Stok daha fazla", LESS: "Stok daha az", NOT_COUNTED: "Sayılmadı" };
const number = (value: number | null) => value == null ? "—" : value.toLocaleString("tr-TR", { maximumFractionDigits: 9 });
export function StockCountComparison({ rows }: { rows: ReturnType<typeof compareStockCount> }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const query = search.trim().toLocaleLowerCase("tr-TR");
  const visible = rows.filter(row => {
    const matchesStatus = filter === "ALL" || (filter === "DIFFERENT" ? row.status === "MORE" || row.status === "LESS" : row.status === filter);
    return matchesStatus && (!query || `${row.name} ${row.sku}`.toLocaleLowerCase("tr-TR").includes(query));
  });
  return <section className="min-w-0 space-y-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{(["MATCH", "MORE", "LESS", "NOT_COUNTED"] as const).map(status => <div key={status} className="border-b p-3"><p className="text-sm text-muted-foreground">{labels[status]}</p><p className="mt-1 text-xl font-semibold">{rows.filter(row => row.status === status).length} ürün</p></div>)}</div>
    <div className="flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 text-sm font-semibold">Ürün / SKU<div className="mt-1 flex h-10 items-center gap-2 rounded-md border bg-white px-3"><Search className="size-4 shrink-0" /><input aria-label="Ürün veya SKU ara" value={search} onChange={event => setSearch(event.target.value)} placeholder="Ürün adı veya SKU ara" className="min-w-0 flex-1 bg-transparent outline-none" /></div></label><label className="text-sm font-semibold">Karşılaştırma durumu<select aria-label="Karşılaştırma durumu" value={filter} onChange={event => setFilter(event.target.value)} className="mt-1 block h-10 max-w-full rounded-md border bg-white px-3"><option value="ALL">Tüm ürünler</option><option value="DIFFERENT">Yalnız fark bulunanlar</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
    <p className="text-sm text-muted-foreground">{visible.length} / {rows.length} ürün</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="border-b bg-muted/40"><tr>{["Ürün", "SKU", "Birim", "Güncel Fiziksel Stok", "Seçilen Sayım", "Fark (Stok − Sayım)", "Durum"].map(label => <th key={label} className="p-3 font-semibold">{label}</th>)}</tr></thead><tbody>{visible.map(row => <tr key={row.id} className={`border-b ${row.status === "LESS" ? "bg-red-50" : row.status === "MORE" ? "bg-amber-50" : ""}`}><td className="p-3 font-medium">{row.name}</td><td className="p-3">{row.sku}</td><td className="p-3">{row.unit}</td><td className="p-3">{number(row.stock)}</td><td className="p-3">{number(row.counted)}</td><td className="p-3 font-semibold">{row.difference != null && row.difference > 0 ? "+" : ""}{number(row.difference)}</td><td className="p-3">{labels[row.status]}</td></tr>)}</tbody></table></div>
    {!visible.length ? <p className="py-6 text-sm text-muted-foreground">Filtreye uygun ürün bulunamadı.</p> : null}
  </section>;
}
