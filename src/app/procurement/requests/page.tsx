import Link from "next/link";
import { PurchaseRequestCancelForm } from "@/components/procurement/purchase-request-cancel-form";
import { canCancelPurchaseRequest } from "@/lib/purchase-request-cancellation";
import { purchaseRequestDraftWarning } from "@/lib/purchase-request-drafts";

import { AppShell } from "@/components/app-shell";
import { PurchaseRequestForm } from "@/components/procurement/purchase-request-form";
import { PurchaseRequestSupplierForm } from "@/components/procurement/purchase-request-supplier-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { procurementDate, procurementLabel, PURCHASE_PRIORITIES, PURCHASE_REQUEST_STATUSES } from "@/lib/procurement";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

type Params = { status?: string; q?: string; from?: string; to?: string; page?: string };

export default async function ProcurementRequestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePermission("procurement");
  const params = await searchParams;
  const page = Math.min(1000000, Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1));
  const date = (value?: string) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(new Date(`${value}T00:00:00+03:00`).getTime()) ? new Date(`${value}T00:00:00+03:00`) : undefined;
  const from = date(params.from), to = date(params.to);
  const where: Prisma.PurchaseRequestWhereInput = {
    status: params.status || { not: "CANCELLED" },
    createdAt: from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86400000) } : {}) } : undefined,
    OR: params.q ? [
      { requestNumber: { contains: params.q, mode: "insensitive" } }, { title: { contains: params.q, mode: "insensitive" } },
      { warehouse: { name: { contains: params.q, mode: "insensitive" } } }, { supplier: { name: { contains: params.q, mode: "insensitive" } } },
      { items: { some: { OR: [{ productName: { contains: params.q, mode: "insensitive" } }, { sku: { contains: params.q, mode: "insensitive" } }] } } },
    ] : undefined,
  };
  const total = await prisma.purchaseRequest.count({ where });
  const pageHref = (value: number) => `/procurement/requests?${new URLSearchParams({ q: params.q ?? "", status: params.status ?? "", from: params.from ?? "", to: params.to ?? "", page: String(value) })}`;
  const [warehouses, suppliers, products, requests] = await Promise.all([
    prisma.warehouse.findMany({ where: { archivedAt: null, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.supplier.findMany({ where: { archivedAt: null, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.product.findMany({
      where: { archivedAt: null, isActive: true },
      select: {
        id: true,
        name: true,
        sku: true,
        unit: true,
        purchasePrice: true,
        vatRate: true,
        stocks: { select: { warehouseId: true, quantity: true } },
        supplierProducts: {
          where: { isActive: true },
          select: { unitPrice: true, lastQuotedAt: true, isPreferred: true },
          orderBy: [{ isPreferred: "desc" }, { lastQuotedAt: "desc" }, { updatedAt: "desc" }],
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.purchaseRequest.findMany({
      where,
      include: {
        warehouse: { select: { name: true } },
        supplier: { select: { name: true } },
        items: { orderBy: { createdAt: "asc" } },
        purchaseOrder: { select: { id: true, orderNumber: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50, skip: (page - 1) * 50,
    }),
  ]);

  return (
    <AppShell activeHref="/procurement/requests" eyebrow="Merkez satın alma" title="Satın Alma Talepleri">
      <div className="space-y-4">
        <PurchaseRequestForm
          warehouses={warehouses}
          suppliers={suppliers}
          products={products.map((product) => ({
            ...product,
            purchasePrice: Number(product.purchasePrice ?? 0),
            supplierProducts: product.supplierProducts.map((mapping) => ({
              unitPrice: mapping.unitPrice == null ? null : Number(mapping.unitPrice),
              lastQuotedAt: mapping.lastQuotedAt?.toISOString() ?? null,
              isPreferred: mapping.isPreferred,
            })),
          }))}
          title="Satın Alma Talebi Oluştur"
        />

        <h2 className="text-lg font-semibold">Talep Geçmişi</h2>
        <div className="flex flex-wrap justify-between gap-3">
          <form className="flex flex-wrap gap-2 rounded-xl border bg-white p-4">
            <input name="q" aria-label="Talep geçmişinde ara" defaultValue={params.q} placeholder="Ürün, SKU, talep no, depo veya tedarikçi ara" className="h-10 min-w-0 w-full sm:w-80 rounded-lg border px-3" />
            <label className="text-sm">Başlangıç<input type="date" name="from" defaultValue={params.from} className="ml-2 h-10 rounded-lg border px-3" /></label>
            <label className="text-sm">Bitiş<input type="date" name="to" defaultValue={params.to} className="ml-2 h-10 rounded-lg border px-3" /></label>
            <select name="status" defaultValue={params.status} className="h-10 rounded-lg border px-3">
              <option value="">Kaldırılanlar Hariç Tüm Durumlar</option>
              {PURCHASE_REQUEST_STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <Button>Filtrele</Button>
          </form>
          <Button asChild variant="outline">
            <Link href="/procurement/orders/new">Talep Olmadan Sipariş Oluştur</Link>
          </Button>
        </div>

        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead className="bg-[#f8faf6] text-xs uppercase text-[#65705f]">
                <tr>{["Talep", "Depo", "Tedarikçi", "Öncelik", "Durum", "Tarihler", "Kalem", "İşlem"].map((header) => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {requests.map((request) => (
                  <tr key={request.id} className={purchaseRequestDraftWarning(request.status, request.createdAt) ? "bg-red-50" : undefined}>
                    <td className="px-4 py-4">
                      <b>{request.requestNumber}</b>
                      <p className="text-xs text-[#65705f]">{request.title}</p>
                      {purchaseRequestDraftWarning(request.status, request.createdAt) ? <p className="mt-1 text-xs font-semibold text-red-700">{purchaseRequestDraftWarning(request.status, request.createdAt)}</p> : null}
                    </td>
                    <td className="px-4 py-4">{request.warehouse.name}</td>
                    <td className="px-4 py-4">
                      {!request.purchaseOrder && !["CANCELLED", "REJECTED", "CONVERTED"].includes(request.status) ? (
                        <PurchaseRequestSupplierForm requestId={request.id} supplierId={request.supplierId} suppliers={suppliers.some((supplier) => supplier.id === request.supplierId) || !request.supplierId ? suppliers : [{ id: request.supplierId, name: request.supplier?.name ?? "Mevcut tedarikçi" }, ...suppliers]} />
                      ) : request.supplier?.name ?? "DİĞER / BELİRSİZ"}
                    </td>
                    <td className="px-4 py-4"><Badge variant="secondary">{procurementLabel(PURCHASE_PRIORITIES, request.priority)}</Badge></td>
                    <td className="px-4 py-4"><Badge variant="outline">{procurementLabel(PURCHASE_REQUEST_STATUSES, request.status)}</Badge></td>
                    <td className="px-4 py-4 text-xs text-[#65705f]">
                      <p><span className="font-medium text-[#111b12]">Sipariş:</span> {procurementDate(request.orderDate)}</p>
                      <p><span className="font-medium text-[#111b12]">İhtiyaç:</span> {procurementDate(request.neededByDate)}</p>
                      <p><span className="font-medium text-[#111b12]">Termin:</span> {procurementDate(request.termDate)}</p>
                    </td>
                    <td className="px-4 py-4">{request.items.length}</td>
                    <td className="px-4 py-4">
                      <Button asChild size="sm" variant="outline" className="mb-2"><Link href={`/procurement/requests/${request.id}`}>İncele</Link></Button>
                      {canCancelPurchaseRequest(request.status, Boolean(request.purchaseOrder)) ? <div className="mb-2"><PurchaseRequestCancelForm requestId={request.id} requestNumber={request.requestNumber} /></div> : null}
                      {request.status === "SUBMITTED" && !request.purchaseOrder ? <Button asChild size="sm" variant="outline" className="mb-2"><Link href={`/procurement/requests/${request.id}`}>Düzenle</Link></Button> : null}
                      {request.purchaseOrder ? (
                        <Button asChild size="sm" variant="outline"><Link href={`/procurement/orders/${request.purchaseOrder.id}`}>{request.purchaseOrder.orderNumber}</Link></Button>
                      ) : request.status === "DRAFT" ? (
                        <Button asChild size="sm" variant="outline"><Link href={`/procurement/requests/${request.id}`}>Düzenle / Onaya Gönder</Link></Button>
                      ) : ["CANCELLED", "REJECTED", "CONVERTED"].includes(request.status) ? (
                        <span className="text-xs text-[#65705f]">Kapalı</span>
                      ) : (
                        <Button asChild size="sm"><Link href={`/procurement/orders/new?requestId=${request.id}`}>Siparişe Dönüştür</Link></Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!requests.length ? (
                  <tr><td colSpan={8} className="p-12 text-center text-[#65705f]">Filtreye uygun satın alma talebi yok.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>
        <nav aria-label="Talep geçmişi sayfaları" className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{total} talep · Sayfa {page} / {Math.max(1, Math.ceil(total / 50))}</span><div className="flex gap-2">{page > 1 ? <Button asChild variant="outline"><Link href={pageHref(page - 1)}>Önceki</Link></Button> : null}{page * 50 < total ? <Button asChild variant="outline"><Link href={pageHref(page + 1)}>Sonraki</Link></Button> : null}</div></nav>
      </div>
    </AppShell>
  );
}
