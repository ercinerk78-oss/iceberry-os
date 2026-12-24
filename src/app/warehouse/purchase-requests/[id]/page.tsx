import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PurchaseRequestForm } from "@/components/procurement/purchase-request-form";
import { PurchaseRequestReopenForm } from "@/components/procurement/purchase-request-reopen-form";
import { PurchaseRequestCancelForm } from "@/components/procurement/purchase-request-cancel-form";
import { canCancelPurchaseRequest } from "@/lib/purchase-request-cancellation";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { procurementDateTime, procurementMoney, procurementLabel, PURCHASE_REQUEST_STATUSES } from "@/lib/procurement";

export const dynamic = "force-dynamic";

export default async function PurchaseRequestDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!["warehouse", "procurement"].some(permission => hasPermissionWithOverrides(user.role, permission as "warehouse" | "procurement", user.permissions))) notFound();
  const { id } = await params;
  const request = await prisma.purchaseRequest.findUnique({ where: { id }, include: { warehouse: { select: { name: true } }, supplier: { select: { name: true } }, items: { orderBy: { createdAt: "asc" } }, purchaseOrder: { select: { id: true, orderNumber: true } } } });
  if (!request) notFound();
  const editable = request.status === "DRAFT" && !request.purchaseOrder;
  const canReadOrders = hasPermissionWithOverrides(user.role, "procurement", user.permissions);
  const warehouses = await prisma.warehouse.findMany({ where: { archivedAt: null, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const suppliers = await prisma.supplier.findMany({ where: { archivedAt: null, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const products = await prisma.product.findMany({ where: { archivedAt: null, isActive: true }, select: {
    id: true, name: true, sku: true, unit: true, purchasePrice: true, vatRate: true,
    stocks: { select: { warehouseId: true, quantity: true } },
    supplierProducts: { where: { isActive: true }, select: { unitPrice: true, lastQuotedAt: true, isPreferred: true }, orderBy: [{ isPreferred: "desc" }, { lastQuotedAt: "desc" }, { updatedAt: "desc" }] },
  }, orderBy: { name: "asc" } });
  const dateInput = (date: Date | null) => date?.toISOString().slice(0, 10) ?? "";
  return <AppShell activeHref={canReadOrders ? "/procurement/requests" : "/warehouse/purchase-requests"} eyebrow={request.requestNumber} title={editable ? "Satın Alma Talebi Taslağı" : "Satın Alma Talebi Detayı"}>
    <div className="space-y-4">
      <Button asChild variant="outline"><Link href={canReadOrders ? "/procurement/requests" : "/warehouse/purchase-requests"}>Taleplere Dön</Link></Button>
      <section className="space-y-3 border-b pb-4">
        <h2 className="text-lg font-semibold">{request.title}</h2>
        <p className="text-sm">{procurementLabel(PURCHASE_REQUEST_STATUSES, request.status)} · {request.warehouse.name} · {request.supplier?.name ?? "DİĞER / BELİRSİZ"} · {procurementDateTime(request.createdAt)}</p>
        {request.notes ? <p className="whitespace-pre-wrap text-sm">{request.notes}</p> : null}
        {request.purchaseOrder ? canReadOrders ? <Button asChild variant="outline"><Link href={`/procurement/orders/${request.purchaseOrder.id}`}>{request.purchaseOrder.orderNumber}</Link></Button> : <p className="text-sm">Bağlı sipariş: {request.purchaseOrder.orderNumber}</p> : null}
        <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b"><tr>{["Ürün", "SKU", "Talep Miktarı", "Onaylanan Miktar", "Tahmini Birim Fiyat", "KDV", "Not"].map(label => <th key={label} className="p-3 font-semibold">{label}</th>)}</tr></thead><tbody>{request.items.map(item => <tr key={item.id} className="border-b"><td className="p-3">{item.productName}</td><td className="p-3">{item.sku}</td><td className="p-3">{item.requestedQuantity.toLocaleString("tr-TR")} {item.unit}</td><td className="p-3">{item.approvedQuantity?.toLocaleString("tr-TR") ?? "—"}</td><td className="p-3">{item.estimatedUnitCost == null ? "—" : procurementMoney(item.estimatedUnitCost)}</td><td className="p-3">%{item.vatRate.toString()}</td><td className="p-3">{item.notes ?? "—"}</td></tr>)}</tbody></table></div>
      </section>
      {canCancelPurchaseRequest(request.status, Boolean(request.purchaseOrder)) ? <PurchaseRequestCancelForm requestId={request.id} requestNumber={request.requestNumber} /> : null}
      {editable ? <PurchaseRequestForm key={request.id} title="Taslağı Düzenle" warehouses={warehouses} suppliers={suppliers}
        products={products.map(product => ({ ...product, purchasePrice: Number(product.purchasePrice ?? 0), supplierProducts: product.supplierProducts.map(mapping => ({ ...mapping, unitPrice: mapping.unitPrice == null ? null : Number(mapping.unitPrice), lastQuotedAt: mapping.lastQuotedAt?.toISOString() ?? null })) }))}
        draft={{ id: request.id, updatedAt: request.updatedAt.toISOString(), title: request.title, warehouseId: request.warehouseId, supplierId: request.supplierId ?? "", priority: request.priority, orderDate: dateInput(request.orderDate), neededByDate: dateInput(request.neededByDate), termDate: dateInput(request.termDate), notes: request.notes ?? "", items: request.items.map(item => ({ productId: item.productId, quantity: item.requestedQuantity, estimatedUnitCost: item.estimatedUnitCost == null ? null : Number(item.estimatedUnitCost), notes: item.notes ?? "" })) }} />
        : request.status === "SUBMITTED" && !request.purchaseOrder ? <PurchaseRequestReopenForm requestId={request.id} />
        : <p role="status">Bu talep onaylanmış, kapanmış veya siparişe dönüşmüş; düzenlemeye kapalı.</p>}
    </div>
  </AppShell>;
}
