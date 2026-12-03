import { z } from "zod";
import { calculateOrderTaxTotals } from "./order-tax-totals";

export const EXTERNAL_SALE = "EXTERNAL_SALE";
export class ExternalSalesError extends Error {}
const optionalText = (max: number) => z.string().trim().max(max).optional().transform(value => value || null);
export const salesCustomerSchema = z.object({
  name: z.string().trim().min(2, "Müşteri adı / unvanı zorunludur.").max(200),
  phone: optionalText(40), email: z.union([z.email(), z.literal("")]).optional().transform(value => value || null),
  taxNumber: z.union([z.string().regex(/^\d{10,11}$/, "Vergi / kimlik numarası 10 veya 11 rakam olmalıdır."), z.literal("")]).optional().transform(value => value || null),
  taxOffice: optionalText(100), address: optionalText(500), city: optionalText(100), district: optionalText(100),
  parasutContactId: z.union([z.string().regex(/^\d{1,30}$/, "Paraşüt müşteri kimliği yalnız rakamlardan oluşmalıdır."), z.literal("")]).optional().transform(value => value || null),
  isActive: z.boolean().default(true),
});

export function isSalesOrder(type: string) { return type === "FRANCHISE_SALE" || type === EXTERNAL_SALE; }
export function externalInvoiceSummary<T extends { id: string; productId: string; shippedQuantity: number; invoicedQuantity: number; unitPrice: number; vatRate: number }>(items: T[]) {
  const lines = items.map(item => {
    if (![item.shippedQuantity, item.invoicedQuantity, item.unitPrice, item.vatRate].every(Number.isFinite)
      || item.shippedQuantity < 0 || item.invoicedQuantity < 0 || item.invoicedQuantity > item.shippedQuantity + 1e-8 || item.unitPrice < 0) throw new Error("Fatura miktarları doğrulanamadı.");
    const quantity = Math.round((item.shippedQuantity - item.invoicedQuantity) * 1e9) / 1e9;
    const totals = calculateOrderTaxTotals([{ lineSubtotal: quantity * item.unitPrice, vatRate: item.vatRate }]);
    return { item, quantity, ...totals };
  }).filter(line => line.quantity > 0);
  const grandTotal = lines.reduce((sum, line) => sum + line.grandTotal, 0);
  return { lines, grandTotal: Math.round(grandTotal * 100) / 100 };
}
