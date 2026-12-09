import { z } from "zod";

export const productPriceChangeSchema = z.object({
  productId: z.string().min(1).max(100),
  expectedUpdatedAt: z.iso.datetime(),
  purchasePrice: z.number().finite().min(0).max(1e9),
  salePrice: z.number().finite().min(0).max(1e9),
}).strict();

export type ProductPriceChange = z.infer<typeof productPriceChangeSchema>;
export class ProductPricingError extends Error {}

export function parseProductPrice(value: string): number {
  const text = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,9})?$/.test(text)) return NaN;
  const number = Number(text.replaceAll(".", "").replace(",", "."));
  return Number.isFinite(number) && number >= 0 && number <= 1e9 ? number : NaN;
}

export function productPriceInput(value: number) {
  return value.toLocaleString("tr-TR", { useGrouping: false, maximumFractionDigits: 9 });
}
