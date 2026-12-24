import { AppShell } from "@/components/app-shell";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CountWorkspace } from "./workspace";
import { countWarehouseOptions, isHotelCountProduct, isHotelCountWarehouse, hotelCountProductNames, countCatalogKey } from "@/lib/count-warehouse-catalog";

export const dynamic = "force-dynamic";
export default async function StockCountsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await requirePermission("warehouse");
  const { id } = await searchParams;
  const rows = await prisma.stockCount.findMany({ include: { warehouse: { select: { name: true } }, _count: { select: { items: true } } }, orderBy: { createdAt: "desc" } });
  const selected = id ? await prisma.stockCount.findUnique({ where: { id }, include: { warehouse: { select: { name: true, code: true } }, items: { include: { product: { select: { name: true, sku: true, unit: true } } }, orderBy: { createdAt: "asc" } } } }) : null;
  const warehouses = countWarehouseOptions(await prisma.warehouse.findMany());
  const products = await prisma.product.findMany({ where: { isActive: true, archivedAt: null }, select: { id: true, name: true, sku: true, unit: true }, orderBy: { name: "asc" } });
  const hotel = isHotelCountWarehouse(selected?.warehouse);
  const missing = hotel ? hotelCountProductNames.filter(name => !products.some(product => countCatalogKey(product.name) === countCatalogKey(name))) : [];
  return <AppShell activeHref="/warehouse/counts" eyebrow="Depo ve lojistik" title="Depo Sayımları">{!warehouses.central ? <p role="alert" className="mb-4 text-red-700">Merkez Depo kaydı güvenli eşleştirilemedi. Depo tanımlarını kontrol edin.</p> : null}{missing.length ? <details className="mb-4 border-b py-3 text-sm text-amber-900"><summary>Otel listesinde eşleşmeyen {missing.length} ürün</summary><ul>{missing.map(name => <li key={name}>{name}</li>)}</ul></details> : null}<CountWorkspace rows={rows.map(row => ({ id: row.id, title: row.title, status: row.status, warehouse: isHotelCountWarehouse(row.warehouse) ? "Otel Depo" : row.warehouse.name, date: (row.startedAt ?? row.createdAt).toISOString(), itemCount: row._count.items }))} warehouses={warehouses.central ? warehouses.options : []} products={hotel ? products.filter(isHotelCountProduct) : products} selected={selected ? { id: selected.id, title: selected.title, status: selected.status, items: selected.items.map(item => ({ productId: item.productId, name: item.product.name, sku: item.product.sku, unit: item.product.unit, quantity: item.countedQuantity, expected: item.expectedQuantity })) } : null} /></AppShell>;
}
