import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import type { goodsReceiptSchema } from "@/lib/validations/procurement";

export function receiptItemsForRecording(input: z.output<typeof goodsReceiptSchema>) {
  const items = input.items.filter(item => item.acceptedQuantity > 0 || item.receivedQuantity > 0 || item.damagedQuantity > 0 || input.closeRemaining && item.expectedQuantity > 0);
  if (!items.length) throw new Error("Mal kabul için en az bir miktar girmelisiniz.");
  return items;
}

export function receiptSubmission(input: z.output<typeof goodsReceiptSchema>, userId?: string) {
  if (!input.submissionId) throw new Error("Mal kabul formunu yenileyip tekrar deneyin.");
  const payload = { ...input, items: [...input.items].sort((a, b) => a.productId.localeCompare(b.productId)), userId: userId ?? null };
  return { id: `manual-${input.submissionId}`, fingerprint: `MREQ:${createHash("sha256").update(JSON.stringify(payload)).digest("hex")}` };
}

export async function receiptReplay(tx: Prisma.TransactionClient, submission: { id: string; fingerprint: string }, purchaseOrderId: string, userId?: string) {
  const existing = await tx.goodsReceipt.findUnique({ where: { id: submission.id }, include: { items: true } });
  if (!existing) return null;
  if (existing.sourceSystem !== "MANUAL" || existing.purchaseOrderId !== purchaseOrderId
    || existing.receivedById !== (userId ?? null) || existing.externalDocumentId !== submission.fingerprint) {
    throw new Error("Bu mal kabul işlemi daha önce farklı bilgilerle kaydedildi. Sayfayı yenileyin.");
  }
  return existing;
}
