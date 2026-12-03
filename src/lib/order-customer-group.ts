import { isEvaluationExcludedHotel } from "./branch-evaluation-eligibility";

export const customerGroupLabels = { franchise: "Franchise Şube", hotel: "Otel", retail: "Perakende Müşteri" } as const;
export type CustomerGroup = keyof typeof customerGroupLabels;
export function orderCustomerGroup(order: { orderType: string; branch?: { branchName: string; concept?: string | null; conceptType?: string | null } | null }): CustomerGroup {
  if (order.orderType === "EXTERNAL_SALE") return "retail";
  return order.branch && isEvaluationExcludedHotel(order.branch) ? "hotel" : "franchise";
}
