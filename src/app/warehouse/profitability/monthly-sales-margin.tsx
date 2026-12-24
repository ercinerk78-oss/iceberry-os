import { loadMonthlyProductMargins } from "@/lib/monthly-product-margin-service";
import { monthlyMarginTotals } from "@/lib/monthly-product-margin";
import { money } from "@/lib/warehouse";

const amount = (value: number | null, currency: string | null) => value == null || !currency ? "Veri eksik" : money(value, currency);
const percent = (value: number | null) => value == null ? "Veri eksik" : `%${value.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;

export async function MonthlySalesMargin({ month, warehouseId, query }: { month: string; warehouseId: string; query: string }) {
  const rows = await loadMonthlyProductMargins(month, warehouseId, query);
  const totals = monthlyMarginTotals(rows);
  return <section className="min-w-0 space-y-5">
    <h2 className="text-lg font-semibold">{new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date(`${month}-01T12:00:00+03:00`))} · Satış ve Alış Maliyeti</h2>
    <p className="text-sm text-muted-foreground">KDV hariç · Fiilen sevk edilen miktarlar ve kayıtlı satış tutarları. Alış tutarı, aynı ayın mal kabullerinin miktar ağırlıklı maliyetidir. Maliyet senaryosudur; fiilî sevk maliyeti değildir.</p>
    {totals.map(total => <div key={total.currency ?? "unknown"} className="grid gap-4 border-y py-4 sm:grid-cols-2 xl:grid-cols-4">
      <div><p className="text-sm text-muted-foreground">Alış Tutarı · {total.currency ?? "Para birimi eksik"}</p><p className="text-xl font-semibold">{amount(total.complete ? total.cost : null, total.currency)}</p></div>
      <div><p className="text-sm text-muted-foreground">Satış Tutarı</p><p className="text-xl font-semibold">{amount(total.complete ? total.sales : null, total.currency)}</p></div>
      <div><p className="text-sm text-muted-foreground">Kâr Marjı</p><p className="text-xl font-semibold">{percent(total.margin)}</p></div>
      <div><p className="text-sm text-muted-foreground">Hesaplanan / Eksik Ürün</p><p className="text-xl font-semibold">{total.complete} / {total.missing}</p></div>
      {total.missing > 0 ? <p role="status" className="text-sm text-amber-800 sm:col-span-2 xl:col-span-4">Toplamlar yalnız {total.complete} eksiksiz ürünü kapsar; {total.missing} ürün hariçtir. Tüm ayın kesin toplamı değildir.</p> : null}
    </div>)}
    <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="border-b bg-muted/40"><tr>{["Ürün", "Satılan Miktar", "Alış Birim", "Satış Birim", "Alış Tutarı", "Satış Tutarı", "Kâr Marjı", "Veri Durumu"].map(label => <th key={label} className="p-3 font-semibold">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={`${row.productId}:${row.currency}`} className={`border-b ${row.issues.length ? "bg-amber-50" : row.margin != null && row.margin < 0 ? "bg-red-50" : ""}`}>
        <td className="p-3 font-medium">{row.name}<span className="block text-xs text-muted-foreground">{row.currency ?? "Para birimi eksik"}</span></td>
        <td className="p-3 tabular-nums">{row.quantity.toLocaleString("tr-TR", { maximumFractionDigits: 6 })} {row.unit}</td>
        <td className="p-3 tabular-nums">{amount(row.purchaseUnit, row.currency)}</td><td className="p-3 tabular-nums">{amount(row.saleUnit, row.currency)}</td>
        <td className="p-3 tabular-nums">{amount(row.cost, row.currency)}</td><td className="p-3 tabular-nums">{amount(row.salesValue, row.currency)}</td><td className="p-3 font-semibold">{percent(row.margin)}</td>
        <td className="p-3">{row.issues.length ? row.issues.join(" · ") : "Tam"}<details className="mt-2 text-xs"><summary className="cursor-pointer">Fiilî sevk maliyeti</summary><p>{row.missingActualCost ? `${row.missingActualCost} kayıtta maliyet eksik` : amount(row.actualCost, row.currency)} · Marj: {percent(row.actualMargin)}</p></details></td>
      </tr>)}</tbody></table></div>
    {!rows.length ? <p className="py-4 text-muted-foreground">Bu ay ve filtrelerde kayıtlı satış sevkiyatı bulunamadı.</p> : null}
  </section>;
}
