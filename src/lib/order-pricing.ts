import { z } from "zod";
import { calculateOrderTaxTotals } from "./order-tax-totals";

export class OrderPricingError extends Error {}
export const orderPriceChangeSchema = z.object({
  orderId: z.string().min(1).max(100), expectedUpdatedAt: z.iso.datetime(),
  reason: z.string().trim().min(3).max(500),
  items: z.array(z.object({ id: z.string().min(1).max(100), unitPrice: z.number().finite().min(0).max(1e9), expectedUnitPrice: z.number().finite().min(0).max(1e9) }).strict()).min(1).max(200),
}).strict().refine(value => new Set(value.items.map(item => item.id)).size === value.items.length, "Aynı kalem birden fazla gönderilemez.");
export type OrderPriceChange = z.infer<typeof orderPriceChangeSchema>;
export type PricingLine = { id: string; quantity: number; unitPrice: number; vatRate: number };
export function priceEditBlockReason(order: { status: string; orderType: string; invoiceStatus: string; parasutInvoiceId: string | null; invoicedAt: Date | null; invoiceTotal: unknown; readyToShipAt: Date | null; shippedAt: Date | null; items: { shippedQuantity: number; invoicedQuantity: number }[] }) {
  if (!["FRANCHISE_SALE", "EXTERNAL_SALE"].includes(order.orderType)) return "Bu sipariş türünde satış fiyatı düzenlenemez.";
  if (order.parasutInvoiceId || order.invoicedAt || order.invoiceTotal !== null || !["NOT_CREATED", "PENDING_MATCH", "NOT_REQUIRED", "DRAFT"].includes(order.invoiceStatus) || order.items.some(item => item.invoicedQuantity > 0)) return "Faturası veya fatura kaydı bulunan siparişin fiyatı değiştirilemez. Önce muhasebe kontrolü gerekir.";
  if (order.shippedAt || order.items.some(item => item.shippedQuantity > 0)) return "Sevkiyatı başlamış siparişin fiyatı değiştirilemez.";
  if (order.readyToShipAt || !["SUBMITTED", "APPROVED", "STOCK_RESERVED", "WAREHOUSE_QUEUE", "PREPARING"].includes(order.status)) return "Fiyat yalnız merkez incelemesinde veya sevke hazır onayından önce düzenlenebilir.";
  return null;
}
export function repriceOrderLines(lines: PricingLine[], prices: { id: string; unitPrice: number }[]) {
  if (lines.length !== prices.length || new Set(prices.map(line => line.id)).size !== prices.length || prices.some(price => !lines.some(line => line.id === price.id))) throw new OrderPricingError("Sipariş kalemleri değişmiş. Sayfayı yenileyin.");
  const repriced = lines.map(line => {
    const unitPrice = prices.find(price => price.id === line.id)!.unitPrice;
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1e9 || !Number.isFinite(line.quantity) || line.quantity <= 0) throw new OrderPricingError("Birim fiyat ve miktarları kontrol edin.");
    const totals = calculateOrderTaxTotals([{ lineSubtotal: unitPrice * line.quantity, vatRate: line.vatRate }]);
    if (!Number.isFinite(totals.grandTotal)) throw new OrderPricingError("Hesaplanan tutar geçersiz.");
    return { id: line.id, unitPrice, lineSubtotal: totals.subtotal, lineVat: totals.vatTotal, lineTotal: totals.grandTotal };
  });
  const totals = repriced.reduce((sum, line) => ({ subtotal: sum.subtotal + line.lineSubtotal, vatTotal: sum.vatTotal + line.lineVat, grandTotal: sum.grandTotal + line.lineTotal }), { subtotal: 0, vatTotal: 0, grandTotal: 0 });
  return { lines: repriced, ...totals };
}
