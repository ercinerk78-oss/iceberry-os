export type TrackedShortage = {
  manualShortShipment?: boolean; manualMissingQuantity?: number | null;
  shortShipmentResolvedAt?: Date | string | null; shippedQuantity?: number; quantity: number;
  shipmentBackorders?: { status: string; outstandingQuantity: number }[];
};
export function orderShortageState(item: TrackedShortage): "open" | "completed" | "cancelled" | "none" {
  const backorders = item.shipmentBackorders ?? [];
  if (backorders.some(row => ["OPEN", "PARTIALLY_FULFILLED"].includes(row.status) && row.outstandingQuantity > 0)) return "open";
  if (item.shortShipmentResolvedAt || backorders.some(row => row.status === "FULFILLED")) return "completed";
  if (backorders.some(row => row.status === "CANCELLED")) return "cancelled";
  if (item.manualShortShipment && item.manualMissingQuantity !== 0) return (item.shippedQuantity ?? 0) >= item.quantity ? "completed" : "open";
  return "none";
}
export type CustomerShortage = { id: string; productName: string; sku: string; quantity: number | null; unit: string; orderNumber: string | null };
