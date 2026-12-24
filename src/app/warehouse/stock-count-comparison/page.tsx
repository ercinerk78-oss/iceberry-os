import Link from "next/link";
import { Prisma } from "@prisma/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { StockCountComparison } from "@/components/warehouse/stock-count-comparison";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { compareStockCount } from "@/lib/stock-count-comparison";
import { isHotelCountWarehouse, isHotelCountProduct } from "@/lib/count-warehouse-catalog";

export const dynamic = "force-dynamic";
const date = (value: Date) => value.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" });
export default async function StockCountComparisonPage({ searchParams }: { searchParams: Promise<{ countId?: string }> }) {
  await requirePermission("warehouse");
  const { countId } = await searchParams;
  const result = await prisma.$transaction(async tx => {
    const counts = await tx.stockCount.findMany({ include: { warehouse: { select: { name: true } } }, orderBy: [{ startedAt: "desc" }, { createdAt: "desc" }] });
    const selectedId = countId ?? counts[0]?.id;
    const selected = selectedId ? await tx.stockCount.findUnique({ where: { id: selectedId }, include: { items: true, warehouse: { select: { name: true, code: true } } } }) : null;
    if (!selected) return { counts, selected, rows: [] };
    const products = await tx.product.findMany({ where: { OR: [{ isActive: true, archivedAt: null }, { id: { in: selected.items.map(item => item.productId) } }] }, select: { id: true, name: true, sku: true, unit: true }, orderBy: { name: "asc" } });
    const stocks = await tx.warehouseStock.findMany({ where: { warehouseId: selected.warehouseId }, select: { productId: true, quantity: true } });
    const visible = isHotelCountWarehouse(selected.warehouse) ? products.filter(product => isHotelCountProduct(product) || selected.items.some(item => item.productId === product.id)) : products;
    return { counts, selected, rows: compareStockCount(visible, selected.items, stocks) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 });
  return <AppShell activeHref="/warehouse/stock-count-comparison" eyebrow="Depo ve lojistik" title="Stok & Sayım Kıyaslama"><div className="min-w-0 space-y-5">
    <form className="flex flex-wrap items-end gap-3 border-b pb-5"><label className="min-w-0 flex-1 text-sm font-semibold">Sayım Tarihi / Kaydı<select name="countId" defaultValue={result.selected?.id ?? ""} className="mt-1 block h-10 w-full min-w-0 rounded-md border bg-white px-3"><option value="" disabled>Sayım seçin</option>{result.counts.map(count => <option key={count.id} value={count.id}>{date(count.startedAt ?? count.createdAt)} · {count.title} · {count.warehouse.name} · {count.status === "DRAFT" ? "Taslak" : "Salt okunur"}</option>)}</select></label><Button disabled={!result.counts.length}>Karşılaştır</Button></form>
    {result.selected ? <><div className="flex flex-wrap items-center justify-between gap-3 text-sm"><p className="font-semibold">{result.selected.warehouse.name} · Sayım: {date(result.selected.startedAt ?? result.selected.createdAt)}{result.selected.status === "DRAFT" ? " · Taslak sayım" : ""}</p><Button asChild variant="outline"><Link href={`/warehouse/counts?id=${encodeURIComponent(result.selected.id)}`}>Sayımı İncele</Link></Button></div><StockCountComparison key={result.selected.id} rows={result.rows} /></> : <p role={countId ? "alert" : "status"}>{countId ? "Seçilen sayım bulunamadı." : "Henüz kayıtlı sayım bulunmuyor."}</p>}
  </div></AppShell>;
}
