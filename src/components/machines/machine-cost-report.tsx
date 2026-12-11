import Link from "next/link";
import { annualMachineCosts, serviceCostYear, type MachineCostRecord } from "@/lib/machines/cost-domain";

type Asset = { id: string; assetCode: string; name: string; faults: MachineCostRecord[] };
const money = (value: string, currency: string) => `${Number(value).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

export function MachineCostReport({ machines, selectedYear, query }: { machines: Asset[]; selectedYear?: string; query: Record<string, string> }) {
  const currentYear = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date()));
  const year = /^\d{4}$/.test(selectedYear ?? "") && Number(selectedYear) >= 1900 && Number(selectedYear) <= 9999 ? Number(selectedYear) : currentYear;
  const years = [...new Set([currentYear, year, ...machines.flatMap(m => m.faults.map(serviceCostYear).filter((v): v is number => v !== null))])].sort((a, b) => b - a);
  const overall = annualMachineCosts(machines.flatMap(m => m.faults), year);
  return <section className="space-y-3 border-t py-4" id="machine-costs">
    <h2 className="text-lg font-semibold">Yıllık Makine Masrafları</h2>
    <form className="flex flex-wrap items-end gap-3">
      {Object.entries(query).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
      <label className="grid gap-1 text-sm">Masraf yılı<select name="costYear" defaultValue={year} className="h-10 rounded-md border px-3">{years.map(y => <option key={y}>{y}</option>)}</select></label>
      <button className="rounded-md border px-4 py-2">Göster</button>
    </form>
    <div className="flex flex-wrap gap-4 text-sm"><strong>{year} toplamı: {overall.totals.map(t => money(t.total, t.currency)).join(" · ") || "0,00 TRY"}</strong><span>Tamamlanan işlem: {overall.completed}</span><span>Maliyeti girilmemiş işlem: {overall.missing}</span></div>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Makine", "Onarım Masrafı", "Bakım Masrafı", "Toplam Masraf", "Maliyeti Eksik"].map(label => <th key={label} className="border-b p-2">{label}</th>)}</tr></thead><tbody>
      {machines.map(machine => { const result = annualMachineCosts(machine.faults, year); return <tr key={machine.id}>
        <td className="border-b p-2"><Link className="font-semibold underline" href={`?id=${encodeURIComponent(machine.id)}&costYear=${year}#machine-service`}>{machine.assetCode} · {machine.name}</Link></td>
        {(["repair", "maintenance", "total"] as const).map(key => <td key={key} className="border-b p-2">{result.totals.map(t => <div key={t.currency} className="whitespace-nowrap">{money(t[key], t.currency)}</div>)}{!result.totals.length && "—"}</td>)}
        <td className={`border-b p-2 ${result.missing ? "font-semibold text-red-700" : ""}`}>{result.missing}</td>
      </tr>; })}
      {!machines.length && <tr><td colSpan={5} className="p-3">Makine kaydı bulunamadı.</td></tr>}
    </tbody></table></div>
  </section>;
}
