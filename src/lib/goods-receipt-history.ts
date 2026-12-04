import type { Prisma } from "@prisma/client";

export const receiptStatusLabels: Record<string, string> = {
  PENDING_MAPPING: "Eşleştirme bekliyor", PENDING_RECEIPT: "Mal kabul bekliyor",
  IN_PROGRESS: "Devam ediyor", COMPLETED: "Tamamlandı", APPROVED: "Onaylandı", CANCELLED: "İptal edildi",
};
export function receiptDifference(expected: number, accepted: number) { return accepted - expected; }
export function receiptDocument(receipt: { id: string; invoiceNumber: string | null; externalDocumentId: string | null }) {
  return receipt.invoiceNumber || (receipt.externalDocumentId?.startsWith("MREQ:") ? null : receipt.externalDocumentId) || receipt.id;
}
function day(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00+03:00`);
  return Number.isFinite(date.getTime()) && new Date(date.getTime() + 10800000).toISOString().slice(0, 10) === value ? date : undefined;
}
export function receiptHistoryFilter(params: { q?: string; from?: string; to?: string; status?: string }): Prisma.GoodsReceiptWhereInput {
  const q = params.q?.trim().slice(0, 200);
  const from = day(params.from), to = day(params.to);
  return {
    ...(params.status === "completed" ? { status: { in: ["COMPLETED", "APPROVED"] } } : params.status === "waiting" ? { status: { in: ["PENDING_MAPPING", "PENDING_RECEIPT", "IN_PROGRESS"] } } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86400000) } : {}) } } : {}),
    ...(q ? { OR: [
      { id: { contains: q, mode: "insensitive" } }, { invoiceNumber: { contains: q, mode: "insensitive" } },
      { supplier: { name: { contains: q, mode: "insensitive" } } },
      { purchaseOrder: { orderNumber: { contains: q, mode: "insensitive" } } },
      { items: { some: { OR: [{ product: { name: { contains: q, mode: "insensitive" } } }, { product: { sku: { contains: q, mode: "insensitive" } } }, { externalProductId: { contains: q, mode: "insensitive" } }] } } },
    ] } : {}),
  };
}
