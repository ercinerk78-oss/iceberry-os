import { DollarSign, Euro } from "lucide-react";
import { loadExchangeRates } from "@/lib/exchange-rates";

export async function DashboardExchangeRates() {
  const data = await loadExchangeRates();
  const format = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  return <section aria-label="Döviz kurları" className="flex min-w-0 flex-wrap items-center justify-between gap-4 border-b border-[#dfe7ed] pb-4 text-sm">
    <div><h2 className="font-semibold">Döviz Kurları</h2><p className="mt-1 text-xs text-[#526371]">TCMB gösterge kuru · Anlık piyasa kuru değildir</p>{data ? <p className="mt-1 text-xs text-[#526371]">Son yayımlanan bülten: {new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" }).format(new Date(`${data.date}T12:00:00+03:00`))}</p> : null}</div>
    {data ? <div className="flex min-w-0 flex-wrap gap-x-8 gap-y-4">{data.rates.map(rate => {
      const Icon = rate.code === "USD" ? DollarSign : Euro;
      return <div key={rate.code} className="min-w-0"><h3 className="mb-1 flex items-center gap-1 font-semibold"><Icon className={`size-4 ${rate.code === "USD" ? "text-[#0077ac]" : "text-[#c7104c]"}`} />{rate.code === "USD" ? "Dolar / TL" : "Euro / TL"}</h3><p className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums"><span>Alış <strong>{format(rate.buying)}</strong></span><span>Satış <strong>{format(rate.selling)}</strong></span></p></div>;
    })}</div> : <p role="status" className="text-xs text-amber-900">Kur bilgisi şu anda alınamıyor.</p>}
  </section>;
}
