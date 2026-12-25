import { notFound } from "next/navigation";
import { requireOrderShortagePermission } from "@/lib/auth";
import { canApproveCentralOrders } from "@/lib/order-access";
import { priceEditBlockReason } from "@/lib/order-pricing";
import { OrderPriceEditor } from "@/components/orders/order-price-editor";
import { orderShortageState } from "@/lib/order-shortage-tracking";
import { CompleteOrderShortageButton } from "@/components/orders/complete-order-shortage-button";
import { ShortageSubstitutionPanel } from "@/components/orders/shortage-substitution-panel";
import Link from "next/link";
import { OrderApprovalButton } from "@/components/orders/order-approval-button";

import { orderCommand } from "@/app/orders/actions";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { backorderReasonLabel, backorderStatusLabel } from "@/lib/backorders";
import { prisma } from "@/lib/prisma";
import { plannedShipmentQuantity } from "@/lib/order-shortage";
import { dateTime, money, ORDER_STATUSES, warehouseLabel } from "@/lib/warehouse";

export const dynamic = "force-dynamic";

export default async function OrderAdminDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireOrderShortagePermission();
  const canAdmin = canApproveCentralOrders(user.role, user.permissions);
  const { id } = await params;
  const order = await prisma.franchiseOrder.findUnique({
    where: { id, status: { notIn: ["DRAFT", "DRAFT_CANCELLED"] } },
    select: {
      id: true,
      orderType: true,
      customerName: true,
      orderNumber: true,
      status: true,
      invoiceStatus: true,
      parasutInvoiceId: true,
      requestedDeliveryDate: true,
      notes: true,
      updatedAt: true,
      invoicedAt: true,
      invoiceTotal: true,
      readyToShipAt: true,
      shippedAt: true,
      grandTotal: true,
      currency: true,
      franchisee: { select: { companyName: true } },
      branch: { select: { branchName: true } },
      warehouse: { select: { name: true } },
      items: {
        select: {
          id: true,
          productName: true,
          manualShortShipment: true,
          manualMissingQuantity: true,
          shortShipmentResolvedAt: true,
          sourceSubstitutions: { select: { id: true, status: true, sourceQuantity: true, replacementQuantity: true, note: true, replacementItem: { select: { productName: true, unit: true, order: { select: { id: true, orderNumber: true } } } } }, orderBy: { createdAt: "desc" } },
          shipmentBackorders: { select: { status: true, outstandingQuantity: true } },
          sku: true,
          quantity: true,
          unit: true,
          unitPrice: true,
          vatRate: true,
          invoicedQuantity: true,
          lineTotal: true,
          shippedQuantity: true,
        },
      },
      activities: {
        select: { id: true, description: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      },
      backorders: {
        include: { product: { select: { name: true, sku: true } }, shipment: { select: { shipmentNumber: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!order) notFound();

  return (
    <AppShell activeHref="/orders/admin" eyebrow="Sipariş inceleme" title={order.orderNumber}>
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Card className="shadow-none">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <Badge>{warehouseLabel(ORDER_STATUSES, order.status)}</Badge>
                <p className="mt-2 font-semibold">
                  {order.orderType === "EXTERNAL_SALE" ? `Harici Satış · ${order.customerName}` : <>{order.franchisee ? `${order.franchisee.companyName} · ` : ""}{order.branch?.branchName ?? "Genel sipariş"}</>}
                </p>
                <p className="text-sm text-[#65705f]">
                  {order.warehouse.name} · Teslim {dateTime(order.requestedDeliveryDate)}
                </p>
              </div>
              <p className="text-2xl font-semibold">{money(order.grandTotal, order.currency)}</p>
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader>
              <CardTitle>Eksik Sevk / Borçlu Ürünler</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {order.backorders.map((item) => (
                <div key={item.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <b>{item.product.name}</b>
                    <Badge>{backorderStatusLabel(item.status)}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-[#65705f]">
                    {item.shipment?.shipmentNumber ?? "Sevkiyat yok"} · Sipariş {item.orderedQuantity} {item.unit} · Sevk {item.shippedQuantity} {item.unit} · Kalan {item.outstandingQuantity} {item.unit}
                  </p>
                  <p className="mt-1 text-xs text-[#65705f]">{backorderReasonLabel(item.reason)}{item.note ? ` · ${item.note}` : ""}</p>
                </div>
              ))}
              {!order.backorders.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-[#65705f]">Bu siparişte eksik sevk kaydı yok.</p> : null}
            </CardContent>
          </Card>

          {order.notes?.trim() ? (
            <section aria-labelledby="order-notes-title" className="min-w-0 space-y-2 border-y border-amber-200 bg-amber-50 px-5 py-4">
              <h2 id="order-notes-title" className="font-semibold text-gray-950">Sipariş Notu</h2>
              <p className="whitespace-pre-wrap break-words text-sm text-gray-950 [overflow-wrap:anywhere]">{order.notes}</p>
            </section>
          ) : null}

          {canAdmin ? <OrderPriceEditor key={order.updatedAt.toISOString()} orderId={order.id} updatedAt={order.updatedAt.toISOString()} items={order.items} grandTotal={order.grandTotal} currency={order.currency} blockedReason={priceEditBlockReason(order)} /> : null}

          <Card className="shadow-none">
            <CardHeader>
              <CardTitle>Ürünler</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {order.items.map((item) => (
                <div key={item.id} className={`flex flex-wrap justify-between gap-3 rounded-lg border p-3 ${orderShortageState(item) === "open" ? "border-rose-500 bg-rose-50 text-rose-800" : orderShortageState(item) === "completed" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : ""}`}>
                  <div>
                    <b>{item.productName}</b>
                    {canAdmin && orderShortageState(item) !== "open" && item.sourceSubstitutions.some(plan => plan.status === "WAITING") ? <ShortageSubstitutionPanel orderId={order.id} itemId={item.id} /> : null}
                    {orderShortageState(item) === "completed" ? <p className="text-sm font-semibold">{item.sourceSubstitutions.some(plan => plan.status === "COMPLETED") ? "Muadil ürünle tamamlandı" : "Eksik Sevk Tamamlandı"}</p> : canAdmin && orderShortageState(item) === "open" ? <CompleteOrderShortageButton orderId={order.id} itemId={item.id} hasPendingSubstitution={item.sourceSubstitutions.some(plan => plan.status === "WAITING")} /> : null}
                    {item.sourceSubstitutions.map(plan => <div key={plan.id} className="mt-2 max-w-lg border-l-2 border-amber-400 pl-3 text-sm text-gray-950"><b>{plan.status === "COMPLETED" ? "Muadil ürünle tamamlandı" : plan.status === "CANCELLED" ? "Muadil bağlantısı iptal edildi" : "Muadil sevki bekleniyor"}</b><p>{plan.sourceQuantity} {item.unit} yerine {plan.replacementQuantity} {plan.replacementItem.unit} {plan.replacementItem.productName} · <Link className="underline" href={`/orders/admin/${plan.replacementItem.order.id}`}>{plan.replacementItem.order.orderNumber}</Link></p><p className="whitespace-pre-wrap break-words">{plan.note}</p></div>)}
                    {item.manualShortShipment ? <p className="text-sm font-bold">Sipariş: {item.quantity} {item.unit} · Bildirilen eksik: {item.manualMissingQuantity ?? "Belirtilmedi"} {item.unit} · Sevke planlanan: {plannedShipmentQuantity(item.quantity, item.manualMissingQuantity) ?? "Belirtilmedi"} {item.unit}</p> : null}
                    <p className="text-sm">Fiilî sevk: {item.shippedQuantity} {item.unit}</p>
                    <p className="text-xs text-[#65705f]">
                      {item.sku} · {item.quantity} {item.unit}
                    </p>
                  </div>
                  <span>{money(item.lineTotal, order.currency)}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          {canAdmin ? <Card className="shadow-none">
            <CardHeader>
              <CardTitle>İşlemler</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {order.orderType === "EXTERNAL_SALE" && <>
                <Button asChild variant="outline"><Link href={`/orders/external/${id}`}>Harici Satış / Fatura</Link></Button>
                {order.status === "STOCK_RESERVED" && <form action={orderCommand.bind(null, id, "queue")}><Button>Depoya Aktar</Button></form>}
              </>}
              {order.status === "SUBMITTED" ? (
                <>
                  <OrderApprovalButton orderId={id} detailed />
                  <form action={orderCommand.bind(null, id, "reject")}>
                    <Button variant="destructive">Reddet</Button>
                  </form>
                </>
              ) : null}
              {order.status === "APPROVED" ? (
                <>
                  <form action={orderCommand.bind(null, id, "invoice")}>
                    <Button>{order.parasutInvoiceId ? "Fatura Oluşturuldu" : "Mock Fatura Oluştur"}</Button>
                  </form>
                  {order.invoiceStatus === "CREATED" ? (
                    <form action={orderCommand.bind(null, id, "queue")}>
                      <Button>Depoya Aktar</Button>
                    </form>
                  ) : null}
                </>
              ) : null}
              {!["REJECTED", "CANCELLED", "SHIPPED", "DELIVERED"].includes(order.status) ? (
                <form action={orderCommand.bind(null, id, "cancel")}>
                  <Button variant="outline">İptal Et</Button>
                </form>
              ) : null}
            </CardContent>
          </Card> : null}
        </div>

        <Card className="h-fit shadow-none">
          <CardHeader>
            <CardTitle>Zaman Çizelgesi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {order.activities.map((activity) => (
              <div key={activity.id} className="border-l-2 border-[#a8ff60] pl-3">
                <p className="text-sm font-medium">{activity.description}</p>
                <p className="text-xs text-[#65705f]">{dateTime(activity.createdAt)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
