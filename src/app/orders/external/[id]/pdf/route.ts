import { currentUser } from "@/lib/auth";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { orderPreviewPdf } from "@/lib/order-preview-pdf";
import { orderPdfFilename } from "@/lib/order-pdf-filename";
import { reportError } from "@/lib/error-reporting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Oturum açmalısınız." }, { status: 401 });
  if (!hasPermissionWithOverrides(user.role, "orders", user.permissions)) return Response.json({ error: "Bu işlem için yetkiniz yok." }, { status: 403 });
  const { id } = await params;
  const order = await prisma.franchiseOrder.findFirst({ where: { id, orderType: "EXTERNAL_SALE" }, include: { items: true, warehouse: true } });
  if (!order) return Response.json({ error: "Satış bulunamadı." }, { status: 404 });
  try {
    const snapshot = order.salesCustomerSnapshot as { address?: string; city?: string; district?: string } | null;
    const bytes = await orderPreviewPdf({ customer: order.customerName ?? "Harici müşteri", address: [snapshot?.address, snapshot?.district, snapshot?.city].filter(Boolean).join(", "), warehouse: order.warehouse.name, notes: order.notes ?? undefined, currency: order.currency, items: order.items.map(i => ({ name: i.productName, sku: i.sku, unit: i.unit, quantity: i.quantity, unitPrice: i.unitPrice, vatRate: i.vatRate, manualShortShipment: i.manualShortShipment, manualMissingQuantity: i.manualMissingQuantity ?? undefined })) });
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${orderPdfFilename(`${order.orderNumber}-${order.customerName ?? "harici"}`)}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { const reference = reportError("EXTERNAL_SALE_PDF_FAILED", error); return Response.json({ error: "PDF oluşturulamadı.", reference }, { status: 500 }); }
}
