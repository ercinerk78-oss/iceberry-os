import Link from "next/link";
import { completedDeliveryLabel } from "@/lib/purchase-delivery-status";

import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PurchaseOrderJpgButton } from "@/components/procurement/purchase-order-jpg-button";
import { Card } from "@/components/ui/card";
import { procurementDate, procurementDateTime, procurementLabel, procurementMoney, PURCHASE_ORDER_STATUSES } from "@/lib/procurement";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Params = { q?: string; status?: string; supplierId?: string; currency?: string; all?: string };

export default async function PurchaseOrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const [suppliers, orders] = await Promise.all([
    prisma.supplier.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.purchaseOrder.findMany({
      where: {
        status: params.status || { notIn: ["CLOSED", "CANCELLED", "RECEIVED"] },
        supplierId: params.supplierId || undefined,
        currency: params.currency || undefined,
        OR: params.q
          ? [
              { orderNumber: { contains: params.q } },
              { supplier: { name: { contains: params.q } } },
              { externalReference: { contains: params.q } },
            ]
          : undefined,
      },
      include: {
        supplier: { select: { name: true } },
        warehouse: { select: { name: true } },
        items: { select: { orderedQuantity: true, receivedQuantity: true } },
        approvals: {
          where: { comment: { not: null } },
          select: { id: true, comment: true, actedAt: true },
          orderBy: { actedAt: "desc" },
          take: 3,
        },
      },
      orderBy: { createdAt: "desc" },
      take: params.all === "1" ? undefined : 150,
    }),
  ]);

  return (
    <AppShell activeHref="/procurement/orders" eyebrow="Merkez satın alma" title="Satın Alma Siparişleri">
      <div className="space-y-4">
        <div className="flex flex-wrap justify-between gap-3">
          <form className="flex flex-wrap gap-2 rounded-xl border bg-white p-4">
            {params.all === "1" ? <input type="hidden" name="all" value="1" /> : null}
            {params.currency ? <input type="hidden" name="currency" value={params.currency} /> : null}
            <input name="q" defaultValue={params.q} placeholder="PO no, tedarikçi veya referans ara" className="h-10 min-w-64 rounded-lg border px-3" />
            <select name="status" defaultValue={params.status} className="h-10 rounded-lg border px-3">
              <option value="">Tüm durumlar</option>
              {PURCHASE_ORDER_STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select name="supplierId" defaultValue={params.supplierId} className="h-10 rounded-lg border px-3">
              <option value="">Tüm tedarikçiler</option>
              {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
            <Button>Filtrele</Button>
          </form>
          <Button asChild>
            <Link href="/procurement/orders/new">Yeni Sipariş</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/procurement/orders/archive">Arşiv</Link>
          </Button>
        </div>
        <p className="text-sm text-[#526371]">Gösterilen sipariş: {orders.length}{params.currency ? ` · Para birimi: ${params.currency}` : ""} · <Link href="/procurement/orders" className="font-semibold underline">Filtreleri temizle</Link></p>

        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-sm">
              <thead className="bg-[#f8faf6] text-xs uppercase text-[#65705f]">
                <tr>{["Sipariş", "Tedarikçi", "Depo", "Durum", "Sipariş Tarihi", "Teslim", "Teslimat", "Fatura", "Ödeme", "Tutar", "İşlem"].map((header) => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {orders.map((order) => {
                  const ordered = order.items.reduce((sum, item) => sum + item.orderedQuantity, 0);
                  const received = order.items.reduce((sum, item) => sum + item.receivedQuantity, 0);
                  return (
                    <tr key={order.id}>
                      <td className="px-4 py-4">
                        <details>
                          <summary className="cursor-pointer font-semibold text-[#111b12]">{order.orderNumber}</summary>
                          <div className="mt-2 space-y-1 text-xs text-[#65705f]">
                            {order.notes ? <p className="rounded-md bg-[#f8faf6] p-2">{order.notes}</p> : null}
                            {order.approvals.map((approval) => (
                              <p key={approval.id} className="rounded-md bg-[#f8faf6] p-2">
{approval.comment} · {procurementDateTime(approval.actedAt)}
                              </p>
                            ))}
                            {!order.notes && !order.approvals.length ? <p>Not yok.</p> : null}
                          </div>
                        </details>
                      </td>
                      <td className="px-4 py-4">{order.supplier.name}</td>
                      <td className="px-4 py-4">{order.warehouse.name}</td>
                      <td className="px-4 py-4"><Badge variant="outline">{completedDeliveryLabel(order.status, order.items) ?? procurementLabel(PURCHASE_ORDER_STATUSES, order.status)}</Badge></td>
                      <td className="px-4 py-4">{procurementDate(order.orderDate)}</td>
                      <td className="px-4 py-4">{procurementDate(order.expectedDeliveryDate)}</td>
                      <td className="px-4 py-4">{received} / {ordered}</td>
                      <td className="px-4 py-4">{order.invoiceStatus}</td>
                      <td className="px-4 py-4">{order.paymentStatus}</td>
                      <td className="px-4 py-4">{procurementMoney(order.grandTotal, order.currency)}</td>
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap gap-2">
                          <Button asChild size="sm" variant="outline"><Link href={`/procurement/orders/${order.id}`}>İncele</Link></Button>
                          <Button asChild size="sm" variant="outline"><Link href={`/procurement/orders/${order.id}/export?format=excel`}>Dışa Aktar</Link></Button>
                          <PurchaseOrderJpgButton orderId={order.id} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!orders.length ? (
                  <tr><td colSpan={11} className="p-12 text-center text-[#65705f]">Filtreye uygun açık satın alma siparişi yok.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
