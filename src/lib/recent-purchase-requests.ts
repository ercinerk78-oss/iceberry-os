export const PURCHASE_REQUEST_WARNING_HOURS = 240;

export function recentPurchaseRequestWhere(productIds: string[], now = new Date()) {
  return {
    productId: { in: [...new Set(productIds)] },
    purchaseRequest: {
      createdAt: { gte: new Date(now.getTime() - PURCHASE_REQUEST_WARNING_HOURS * 60 * 60 * 1000), lte: now },
      status: { notIn: ["CANCELLED", "REJECTED"] },
    },
  };
}

export type RecentPurchaseRequest = {
  href?: string;
  id: string;
  kind: "REQUEST" | "ORDER";
  status: string;
  productId: string;
  requestNumber: string;
  createdAt: string;
  warehouseName: string;
  quantity: number;
  unit: string;
};

export function recentPurchaseOrderWhere(productIds: string[], now = new Date()) {
  return {
    productId: { in: [...new Set(productIds)] },
    purchaseOrder: { createdAt: { gte: new Date(now.getTime() - PURCHASE_REQUEST_WARNING_HOURS * 60 * 60 * 1000), lte: now }, status: { notIn: ["CANCELLED", "REJECTED"] } },
  };
}

export function mergeRecentPurchases(requests: RecentPurchaseRequest[], orders: (RecentPurchaseRequest & { sourceRequestId: string | null })[]) {
  const converted = new Set(orders.filter(row => row.sourceRequestId).map(row => `${row.sourceRequestId}:${row.productId}`));
  return [...requests.filter(row => !converted.has(`${row.id}:${row.productId}`)), ...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
