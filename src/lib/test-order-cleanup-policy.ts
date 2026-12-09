export const REQUESTED_TEST_ORDERS = [
  "IB-20261201-139500", "IB-20261119-0BC04F", "IB-20261119-3B90EE", "IB-20261117-A68DB4",
] as const;

export function testOrderCleanupBlock(order: {
  orderNumber: string; status: string; invoiceStatus: string;
  parasutInvoiceId: string | null; parasutInvoiceNumber: string | null;
  invoicedAt: Date | null; shippedAt: Date | null; deliveredAt: Date | null;
  shipment: unknown; relatedCount: number; stockMovementCount: number;
  items: { reservedQuantity: number; pickedQuantity: number; packedQuantity: number;
    shippedQuantity: number; deliveredQuantity: number; returnedQuantity: number;
    invoicedQuantity: number; relatedCount: number }[];
}) {
  if (!(REQUESTED_TEST_ORDERS as readonly string[]).includes(order.orderNumber)) return "Bu sipariş temizlik kapsamı dışında.";
  if (!["CANCELLED", "REJECTED"].includes(order.status)) return "Sipariş iptal edilmiş veya reddedilmiş değil.";
  if (order.parasutInvoiceId || order.parasutInvoiceNumber || order.invoicedAt ||
      !["NOT_CREATED", "PENDING_MATCH", "NOT_REQUIRED", "CREATE_LATER"].includes(order.invoiceStatus)) return "Fatura bağlantısı veya doğrulanması gereken fatura durumu var.";
  if (order.shipment || order.shippedAt || order.deliveredAt || order.relatedCount || order.stockMovementCount) return "Stok, sevkiyat veya operasyon bağlantısı var; silinemez.";
  if (order.items.some(item => item.relatedCount || [item.reservedQuantity, item.pickedQuantity,
    item.packedQuantity, item.shippedQuantity, item.deliveredQuantity, item.returnedQuantity,
    item.invoicedQuantity].some(value => value !== 0))) return "Ürünlerde stok, fatura veya operasyon hareketi var; silinemez.";
  return null;
}
