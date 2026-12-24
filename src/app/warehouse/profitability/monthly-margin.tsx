import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { ProductMarginTable } from "@/components/warehouse/product-margin-table";
import { calculateStockMargins, marginRowsSchema, marginTotals, filterMarginRows, type MarginBasis } from "@/lib/product-margin";
import { money } from "@/lib/warehouse";

export async function MonthlyMargin({ from, to, snapshotId, basis, includeVat, warehouseId, query, basePath }: { from: string; to: string; snapshotId?: string; basis: MarginBasis; includeVat: boolean; warehouseId: string; query: string; basePath: string }) {
  if (from > to) return <p role="alert" className="text-red-700">İlk ay son aydan sonra olamaz.</p>;
  const snapshots = await prisma.productMarginSnapshot.findMany({ where: { month: { gte: from, lte: to } }, select: { id: true, month: true, capturedAt: true }, orderBy: [{ capturedAt: "desc" }, { id: "desc" }] });
  const latest = [...new Map([...snapshots].reverse().map(row => [row.month, row])).values()].sort((a, b) => b.month.localeCompare(a.month));
  const records = latest.length ? await prisma.productMarginSnapshot.findMany({ where: { id: { in: latest.map(row => row.id) } } }) : [];
  const selectedId = snapshots.some(row => row.id === snapshotId) ? snapshotId : latest[0]?.id;
  const selected = selectedId ? await prisma.productMarginSnapshot.findUnique({ where: { id: selectedId } }) : null;
  const fields = { tab: "monthly", basis, tax: includeVat ? "included" : "excluded", warehouse: warehouseId, from, to, q: query };
  const href = (id: string) => `${basePath}?${new URLSearchParams({ ...fields, snapshot: id })}`;
  const stamp = (date: Date) => date.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" });
  return <section className="space-y-5">
    <p className="text-sm text-muted-foreground">Aylık özet her ayın son saklanan kaydını kullanır; kesin kayıt zamanı gösterilir. Kaydı olmayan aylar hesaplanmaz. Ay sonu değerlendirmesi için ay sonunda stok kaydı saklanmalıdır.</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b"><tr>{["Ay", "Kayıt Zamanı", "Para Birimi", "Alıştan Değer", "Satıştan Değer", "Kâr Marjı (KDV Hariç)", "Eksik Veri"].map(label => <th key={label} className="p-3 font-semibold">{label}</th>)}</tr></thead><tbody>{latest.map(snapshot => {
      const record = records.find(row => row.id === snapshot.id)!;
      const totals = marginTotals(calculateStockMargins(filterMarginRows(marginRowsSchema.parse(record.rows), warehouseId, query), basis, includeVat));
      return totals.map(total => <tr key={`${snapshot.id}:${total.currency}`} className="border-b"><td className="p-3"><Link className="font-semibold underline" href={href(snapshot.id)}>{snapshot.month}</Link></td><td className="p-3">{stamp(snapshot.capturedAt)}</td><td className="p-3">{total.currency}</td><td className="p-3">{total.costValue == null ? "Veri eksik" : money(total.costValue, total.currency)}</td><td className="p-3">{total.saleValue == null ? "Veri eksik" : money(total.saleValue, total.currency)}</td><td className="p-3">{total.margin == null ? "Hesaplanamıyor" : `%${total.margin.toLocaleString("tr-TR")}`}</td><td className="p-3">{total.incomplete}</td></tr>);
    })}</tbody></table></div>
    {!snapshots.length ? <p className="text-sm">Bu aylarda saklanmış stok marjı kaydı bulunmuyor.</p> : <form className="flex flex-wrap items-end gap-3">{Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}<label className="min-w-0 text-sm font-semibold">Arşiv Kaydı<select name="snapshot" defaultValue={selectedId} className="mt-1 block h-10 w-full rounded-md border px-3">{snapshots.map(row => <option key={row.id} value={row.id}>{stamp(row.capturedAt)}</option>)}</select></label><Button variant="outline">İncele</Button></form>}
    {selected ? <><h2 className="font-semibold">Kayıt: {stamp(selected.capturedAt)}</h2><ProductMarginTable rows={filterMarginRows(marginRowsSchema.parse(selected.rows), warehouseId, query)} basis={basis} includeVat={includeVat} /></> : null}
  </section>;
}
