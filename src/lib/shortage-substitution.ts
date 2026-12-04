import { z } from "zod";

export const shortageSubstitutionSchema = z.object({
  sourceOrderId: z.string().min(1).max(100), sourceItemId: z.string().min(1).max(100),
  replacementItemId: z.string().min(1).max(100), replacementQuantity: z.number().finite().positive().max(1e9),
  note: z.string().trim().min(3).max(1000),
}).strict();
export class SubstitutionError extends Error {}
export function sameSubstitutionCustomer(a: { orderType: string; branchId: string | null; salesCustomerId: string | null }, b: typeof a) {
  if (a.orderType !== b.orderType) return false;
  if (a.orderType === "FRANCHISE_SALE") return !!a.branchId && a.branchId === b.branchId;
  return a.orderType === "EXTERNAL_SALE" && !!a.salesCustomerId && a.salesCustomerId === b.salesCustomerId;
}
export function substitutionShippedQuantity(item: { shippedQuantity: number; returnedQuantity: number }, shipmentQuantity: number) {
  if (![item.shippedQuantity, item.returnedQuantity, shipmentQuantity].every(value => Number.isFinite(value) && value >= 0)) return 0;
  return Math.max(0, Math.min(item.shippedQuantity, shipmentQuantity) - item.returnedQuantity);
}
export function knownShortageQuantity(item: { manualMissingQuantity: number | null; shipmentBackorders: { status: string; outstandingQuantity: number }[] }) {
  const open = item.shipmentBackorders.filter(row => ["OPEN", "PARTIALLY_FULFILLED"].includes(row.status) && row.outstandingQuantity > 0);
  return open.length ? open.reduce((sum, row) => sum + row.outstandingQuantity, 0) : item.manualMissingQuantity;
}
export type SubstitutionView = { id: string; status: string; sourceQuantity: number; replacementQuantity: number; note: string; orderNumber: string; productName: string; unit: string; shippedQuantity: number };
export type SubstitutionOptions = { source: { productName: string; quantity: number | null; unit: string }; plan: SubstitutionView | null; orders: { id: string; orderNumber: string; items: { id: string; productName: string; sku: string; quantity: number; shippedQuantity: number; unit: string }[] }[] };
