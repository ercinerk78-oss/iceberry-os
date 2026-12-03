import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, UsersRound } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { ExternalSaleEditor } from "@/components/orders/external-sale-editor";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { money, dateTime, ORDER_STATUSES, warehouseLabel } from "@/lib/warehouse";

export const dynamic = "force-dynamic";
export default async function ExternalSalesPage({ searchParams }: { searchParams: Promise<{ draft?: string; q?: string; status?: string; page?: string; month?: string }> }) {
  await requirePermission("orders");
  const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Number(params.page) || 1));
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month : undefined;
  const start = month ? new Date(`${month}-01T00:00:00+03:00`) : undefined;
  const end = start ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 2, 1, -3)) : undefined;
  const status = ORDER_STATUSES.some(([key]) => key === params.status) ? params.status : undefined;
  const where = { orderType: "EXTERNAL_SALE", ...(status ? { status } : {}), ...(start ? { createdAt: { gte: start, lt: end } } : {}), ...(params.q ? { OR: [{ orderNumber: { contains: params.q.slice(0, 200), mode: "insensitive" as const } }, { customerName: { contains: params.q.slice(0, 200), mode: "insensitive" as const } }] } : {}) };
  const [warehouses, customers, products, orders, count, draft] = await Promise.all([
    prisma.warehouse.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.salesCustomer.findMany({ where: { isActive: true }, select: { id: true, name: true, phone: true }, orderBy: { name: "asc" } }),
    prisma.product.findMany({ where: { isActive: true, archivedAt: null }, select: { id: true, name: true, sku: true, unit: true, salePrice: true, vatRate: true, currency: true, stocks: { select: { warehouseId: true, availableQuantity: true } } }, orderBy: { name: "asc" } }),
    prisma.franchiseOrder.findMany({ where, select: { id: true, orderNumber: true, customerName: true, status: true, grandTotal: true, currency: true, salesPaymentStatus: true, invoiceStatus: true, updatedAt: true, items: { select: { id: true } } }, orderBy: { updatedAt: "desc" }, take: 25, skip: (Math.floor(page) - 1) * 25 }),
    prisma.franchiseOrder.count({ where }),
    params.draft ? prisma.franchiseOrder.findFirst({ where: { id: params.draft, orderType: "EXTERNAL_SALE", status: "DRAFT" }, include: { items: true } }) : null,
  ]);
  if (params.draft && !draft) notFound();
  const pageUrl = (n: number) => { const p = new URLSearchParams(); for (const k of ["q", "status", "month"] as const) if (params[k]) p.set(k, params[k]!); p.set("page", String(n)); return `/orders/external?${p}`; };
  return <AppShell activeHref="/orders/external" eyebrow="Depo ve Lojistik" title="Harici Satışlar">
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href="/orders/external"><Plus className="size-4" />Yeni Satış</Link></Button><Button asChild variant="outline"><Link href="/orders/external/customers"><UsersRound className="size-4" />Müşteriler</Link></Button></div>
      <section className="border-b pb-6"><h2 className="mb-4 text-lg font-semibold">{draft ? `${draft.orderNumber} · Taslağı Düzenle` : "Yeni Harici Satış"}</h2>
        {!warehouses.length ? <p>Satış oluşturmak için aktif depo bulunmalıdır.</p> : !customers.length ? <Link className="font-semibold underline" href="/orders/external/customers">Önce harici müşteri ekleyin</Link> : <ExternalSaleEditor key={draft?.id ?? "new"} warehouses={warehouses} customers={customers} products={products.map(p => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit, salePrice: p.salePrice, vatRate: p.vatRate, currency: p.currency, available: Object.fromEntries(p.stocks.map(s => [s.warehouseId, s.availableQuantity])) }))} initial={{ id: draft?.id ?? crypto.randomUUID(), version: draft?.draftVersion ?? 0, saved: !!draft, customerId: draft?.salesCustomerId ?? "", warehouseId: draft?.warehouseId ?? warehouses[0].id, notes: draft?.notes ?? "", requestedDeliveryDate: draft?.requestedDeliveryDate?.toISOString().slice(0, 10) ?? "", items: draft?.items.map(line => ({ productId: line.productId, quantity: line.quantity, unitPrice: line.unitPrice, manualShortShipment: line.manualShortShipment, ...(line.manualMissingQuantity ? { manualMissingQuantity: line.manualMissingQuantity } : {}) })) ?? [] }} />}
      </section>
      <section><h2 className="mb-3 text-lg font-semibold">Satış Kayıtları · {count}</h2>
        <form className="mb-3 flex flex-wrap gap-2"><input aria-label="Satış ara" name="q" defaultValue={params.q} placeholder="Müşteri veya satış numarası ara" className="h-10 min-w-0 flex-1 rounded-md border px-3" /><input aria-label="Satış dönemi" name="month" type="month" defaultValue={month} className="h-10 rounded-md border px-2" /><select aria-label="Satış durumu" name="status" defaultValue={status} className="h-10 rounded-md border px-2"><option value="">Tüm durumlar</option>{ORDER_STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><Button variant="outline">Filtrele</Button></form>
        <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr>{["Satış", "Müşteri", "Durum", "Kalem", "Tutar", "Ödeme", "Güncelleme", "İşlem"].map(t => <th key={t} className="border-b p-3">{t}</th>)}</tr></thead><tbody>{orders.map(o => <tr key={o.id}><td className="border-b p-3 font-medium">{o.orderNumber}</td><td className="border-b p-3">{o.customerName ?? "-"}</td><td className="border-b p-3">{warehouseLabel(ORDER_STATUSES, o.status)}</td><td className="border-b p-3">{o.items.length}</td><td className="border-b p-3">{money(o.grandTotal, o.currency)}</td><td className="border-b p-3">{o.salesPaymentStatus === "PAID" ? "Tahsil edildi" : "Bekliyor"}</td><td className="border-b p-3">{dateTime(o.updatedAt)}</td><td className="border-b p-3"><Link className="font-semibold underline" href={o.status === "DRAFT" ? `/orders/external?draft=${o.id}` : `/orders/external/${o.id}`}>{o.status === "DRAFT" ? "Düzenle" : "İncele"}</Link></td></tr>)}</tbody></table>{!orders.length && <p className="p-6 text-sm">Satış kaydı bulunamadı.</p>}</div>
        <div className="mt-3 flex gap-4 text-sm">{page > 1 && <Link href={pageUrl(page - 1)}>Önceki</Link>}{page * 25 < count && <Link href={pageUrl(page + 1)}>Sonraki</Link>}</div>
      </section>
    </div>
  </AppShell>;
}
