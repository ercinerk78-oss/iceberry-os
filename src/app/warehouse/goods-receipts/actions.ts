"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

import { audit, requirePermission } from "@/lib/auth";
import { createGoodsReceipt } from "@/lib/procurement-service";
import { reportError } from "@/lib/error-reporting";

export type GoodsReceiptActionState = { ok: boolean; message: string };

export async function createGoodsReceiptAction(_: GoodsReceiptActionState, formData: FormData): Promise<GoodsReceiptActionState> {
  try {
    const user = await requirePermission("warehouse");
    if (!formData.get("submissionId")) return { ok: false, message: "Mal kabul formunu yenileyip tekrar deneyin." };
    const receipt = await createGoodsReceipt({
      submissionId: String(formData.get("submissionId") || ""),
      purchaseOrderId: String(formData.get("purchaseOrderId") || ""),
      closeRemaining: formData.get("closeRemaining") === "on",
      invoiceNumber: optionalString(formData.get("invoiceNumber")),
      deliveryDate: optionalString(formData.get("deliveryDate")),
      notes: optionalString(formData.get("notes")),
      items: receiptItemsFromForm(formData),
    }, user.id);

    const hasStockEntry = receipt.items.some(item => item.acceptedQuantity > 0);
    await audit("GOODS_RECEIPT_COMPLETED", "GoodsReceipt", receipt.id, hasStockEntry ? "Mal kabul sayımı tamamlandı ve stoklara işlendi." : "Mal kabul kaydedildi; stok girişi yapılmadı.", user.id).catch((error: unknown) => {
      reportError("GOODS_RECEIPT_AUDIT_FAILED", error);
    });
    revalidatePath("/warehouse/goods-receipts");
    revalidatePath("/warehouse/stock");
    revalidatePath("/warehouse/movements");
    revalidatePath("/procurement");
    revalidatePath("/procurement/orders");
    revalidatePath(`/procurement/orders/${String(formData.get("purchaseOrderId") || "")}`);
    return { ok: true, message: formData.get("closeRemaining") === "on" ? hasStockEntry ? "Mal kabul kaydedildi ve sipariş kapatıldı." : "Yeni stok girişi yapılmadan sipariş kapatıldı." : "Mal kabul kaydedildi, kabul edilen miktarlar stoğa işlendi." };
  } catch (error) {
    if (error instanceof ZodError) return { ok: false, message: "Mal kabul bilgilerini kontrol edin. Sayfayı yenileyip tekrar deneyin." };
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2028", "P2034"].includes(error.code)) {
      const reference = reportError("GOODS_RECEIPT_TRANSACTION_FAILED", error);
      return { ok: false, message: `Stok kaydı tamamlanamadı. Sayfayı yenileyip kalan miktarları kontrol ederek tekrar deneyin. Hata takip kodu: ${reference}` };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError || error instanceof Prisma.PrismaClientInitializationError || error instanceof Prisma.PrismaClientValidationError || error instanceof Prisma.PrismaClientUnknownRequestError) {
      const reference = reportError("GOODS_RECEIPT_DATABASE_FAILED", error);
      return { ok: false, message: `Mal kabul kaydedilemedi. Sayfayı yenileyip tekrar deneyin. Hata takip kodu: ${reference}` };
    }
    return { ok: false, message: error instanceof Error ? error.message : "Mal kabul kaydedilemedi." };
  }
}

function receiptItemsFromForm(formData: FormData) {
  const productIds = formData.getAll("productId").map(String);
  const expectedQuantities = formData.getAll("expectedQuantity").map(Number);
  const receivedQuantities = formData.getAll("receivedQuantity").map(Number);
  const acceptedQuantities = formData.getAll("acceptedQuantity").map(Number);
  const damagedQuantities = formData.getAll("damagedQuantity").map(Number);
  const lotNumbers = formData.getAll("lotNumber").map(String);
  const expirationDates = formData.getAll("expirationDate").map(String);
  const notes = formData.getAll("itemNotes").map(String);

  return productIds
    .map((productId, index) => ({
      productId,
      expectedQuantity: finiteOrZero(expectedQuantities[index]),
      receivedQuantity: finiteOrZero(receivedQuantities[index]),
      acceptedQuantity: finiteOrZero(acceptedQuantities[index]),
      damagedQuantity: finiteOrZero(damagedQuantities[index]),
      lotNumber: lotNumbers[index] || undefined,
      expirationDate: expirationDates[index] || undefined,
      notes: notes[index] || undefined,
    }))
    .filter((item) => item.productId);
}

function finiteOrZero(value: number) {
  return Number.isFinite(value) ? value : 0;
}

function optionalString(value: FormDataEntryValue | null) {
  const text = String(value || "").trim();
  return text || undefined;
}
