import { prisma } from "@/lib/prisma";
import { profitability } from "@/lib/stock-profitability";
import { money } from "@/lib/warehouse";

type Period = { month: number; currency: string | null; netSales: number; cost: number; incompleteSales: number };
export async function RealizedMargin({ year, warehouseId }: { year: number; warehouseId: string }) {
  const from = new Date(`${year}-01-01T00:00:00+03:00`), to = new Date(`${year + 1}-01-01T00:00:00+03:00`);
  const monthly = await prisma.$queryRaw<Period[]>`
    SELECT extract(month FROM "occurredAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Istanbul')::int AS month,
      "valuationCurrency" AS currency, COALESCE(sum("netSalesAmount"), 0)::float8 AS "netSales",
      COALESCE(sum("totalCost") FILTER (WHERE "netSalesAmount" IS NOT NULL), 0)::float8 AS cost,
      count(*) FILTER (WHERE "totalCost" IS NULL OR "netSalesAmount" IS NULL)::int AS "incompleteSales"
    FROM "StockMovement" WHERE "occurredAt" >= ${from} AND "occurredAt" < ${to}
      AND ("netSalesAmount" IS NOT NULL OR ("movementType" = 'SHIPMENT_OUT' AND "valuationCurrency" IS NULL))
      AND (${warehouseId} = '' OR "warehouseId" = ${warehouseId})
    GROUP BY 1, 2 ORDER BY 1, 2`;
  const yearly = new Map<string | null, Period>();
  for (const period of monthly) {
    const total = yearly.get(period.currency);
    if (!total) yearly.set(period.currency, { ...period, month: 0 });
    else { total.netSales += period.netSales; total.cost += period.cost; total.incompleteSales += period.incompleteSales; }
  }
  const sections = [{ title: "Yıllık Toplam", periods: [...yearly.values()] }, { title: "Aylık Dağılım", periods: monthly }];
  return <div className="space-y-5"><p className="text-sm text-muted-foreground">KDV hariç fiili sevk kayıtları. Eksik satış veya maliyet verisi varsa marj üretilmez.</p>{sections.map(({ title, periods }) => <section key={title} className="space-y-3"><h2 className="font-semibold">{title}</h2><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b bg-muted/40"><tr>{["Dönem", "Para Birimi", "Net Satış", "Sevk Maliyeti", "Kâr Marjı", "Eksik Kayıt"].map(label => <th key={label} className="p-3 font-semibold">{label}</th>)}</tr></thead><tbody>{periods.map(period => { const value = profitability(period.netSales, period.cost, period.incompleteSales); return <tr key={`${period.month}:${period.currency}`} className="border-b"><td className="p-3">{period.month ? new Date(Date.UTC(year, period.month - 1, 15)).toLocaleDateString("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" }) : year}</td><td className="p-3">{period.currency ?? "Bilinmiyor"}</td><td className="p-3">{period.currency ? money(period.netSales, period.currency) : "—"}</td><td className="p-3">{period.currency && !period.incompleteSales ? money(period.cost, period.currency) : "Veri eksik"}</td><td className="p-3 font-semibold">{period.currency && value.margin != null ? `%${value.margin.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}` : "Hesaplanamıyor"}</td><td className="p-3">{period.incompleteSales}</td></tr>; })}</tbody></table></div>{!periods.length ? <p className="text-sm">Bu dönemde sevk kaydı bulunamadı.</p> : null}</section>)}</div>;
}
