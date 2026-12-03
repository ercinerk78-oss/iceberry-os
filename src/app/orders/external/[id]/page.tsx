import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { ExternalInvoiceForm } from "@/components/orders/external-invoice-form";
import { setExternalPayment } from "@/app/orders/external/actions";
import { requirePermission } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ParasutClient } from "@/lib/integrations/parasut/client";
import { money, dateTime, ORDER_STATUSES, warehouseLabel } from "@/lib/warehouse";

export const dynamic = "force-dynamic";
export default async function ExternalSaleDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("orders");
  const { id } = await params;
  const order = await prisma.franchiseOrder.findFirst({ where: { id, orderType: "EXTERNAL_SALE" }, include: { items: true, warehouse: true, activities: { orderBy: { createdAt: "desc" }, take: 50 } } });
  if (!order) notFound();
  const canInvoice = hasPermissionWithOverrides(user.role, "invoice", user.permissions);
  const snapshot = order.salesCustomerSnapshot as { address?: string; city?: string; district?: string } | null;
  return <AppShell activeHref="/orders" eyebrow="Perakende Müşteri Siparişi" title={order.orderNumber}>
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3 text-sm"><Link className="underline" href="/orders/external">Satışlara Dön</Link>{order.status === "DRAFT" && <Link className="underline" href={`/orders/external?draft=${id}`}>Taslağı Düzenle</Link>}<a className="underline" href={`/orders/external/${id}/pdf`} target="_blank" rel="noreferrer">PDF Al</a>{hasPermissionWithOverrides(user.role, "order_admin", user.permissions) && order.status !== "DRAFT" && <Link className="underline" href={`/orders/admin/${id}`}>Merkez Onayı</Link>}{hasPermissionWithOverrides(user.role, "warehouse", user.permissions) && !["DRAFT", "SUBMITTED"].includes(order.status) && <Link className="underline" href={`/warehouse/orders/${id}`}>Depo Hazırlık / Sevkiyat</Link>}</div>
      <section className="flex flex-wrap justify-between gap-4 border-y py-4"><div><h2 className="text-lg font-semibold">{order.customerName}</h2><p className="text-sm">{[snapshot?.address, snapshot?.district, snapshot?.city].filter(Boolean).join(", ")}</p><p className="mt-2 text-sm">{warehouseLabel(ORDER_STATUSES, order.status)} · {order.warehouse.name}</p></div><p className="text-xl font-semibold">{money(order.grandTotal, order.currency)}</p></section>
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr>{["Ürün", "Sipariş", "Sevk", "Faturalanan", "Birim fiyat", "Tutar"].map(t => <th className="border-b p-3" key={t}>{t}</th>)}</tr></thead><tbody>{order.items.map(line => <tr key={line.id}><td className="border-b p-3"><b>{line.productName}</b><small className="block">{line.sku} · {line.unit}</small></td><td className="border-b p-3">{line.quantity}</td><td className="border-b p-3">{line.shippedQuantity}</td><td className="border-b p-3">{line.invoicedQuantity}</td><td className="border-b p-3">{money(line.unitPrice, order.currency)}</td><td className="border-b p-3">{money(line.lineTotal, order.currency)}</td></tr>)}</tbody></table></div>
      <section className="space-y-3 border-b pb-5"><h2 className="font-semibold">Fatura ve Ödeme</h2><p className="text-sm">Paraşüt faturası: {order.parasutInvoiceNumber ?? order.parasutInvoiceId ?? "Henüz eşleştirilmedi"} · Fatura toplamı: {money(Number(order.invoiceTotal ?? 0), order.currency)}</p><p className="text-sm">Ödeme: {order.salesPaymentStatus === "PAID" ? "Tahsil edildi" : "Bekliyor"}</p>{canInvoice && order.items.some(line => line.shippedQuantity > line.invoicedQuantity) && <ExternalInvoiceForm orderId={id} configured={new ParasutClient().isConfigured()} />}{canInvoice && <form action={setExternalPayment.bind(null, id)} className="flex flex-wrap gap-2"><select name="status" aria-label="Ödeme durumu" defaultValue={order.salesPaymentStatus} className="h-10 rounded-md border px-3"><option value="UNPAID">Ödeme bekliyor</option><option value="PAID">Tahsil edildi</option></select><Button variant="outline">Ödeme Bilgisini Kaydet</Button></form>}</section>
      {order.notes && <section><h2 className="font-semibold">Açıklama</h2><p className="whitespace-pre-wrap text-sm">{order.notes}</p></section>}
      <section><h2 className="mb-3 font-semibold">Zaman Çizelgesi</h2><div className="space-y-3">{order.activities.map(a => <div key={a.id} className="border-l-2 pl-3 text-sm"><p>{a.description}</p><small>{dateTime(a.createdAt)}</small></div>)}</div></section>
    </div>
  </AppShell>;
}
