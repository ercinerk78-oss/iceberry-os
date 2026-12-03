"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { draftRequestSchema } from "@/lib/order-draft";
import { DraftConflict, saveOrderDraft } from "@/lib/order-draft-service";
import { ExternalSalesError, salesCustomerSchema } from "@/lib/external-sales";
import { reportError } from "@/lib/error-reporting";
import { createExternalSaleInvoice, matchExternalSaleInvoice } from "@/lib/external-sales-invoicing";

const refresh = () => { for (const path of ["/orders", "/orders/external", "/orders/admin", "/warehouse/orders", "/warehouse/shipments"]) revalidatePath(path); };
export async function saveExternalDraft(raw: unknown) {
  const user = await requirePermission("orders");
  const parsed = draftRequestSchema.safeParse(raw);
  if (!parsed.success || parsed.data.orderType !== "EXTERNAL_SALE") return { ok: false as const, message: "Müşteri, ürün, miktar ve fiyat alanlarını kontrol edin." };
  try {
    const record = await saveOrderDraft(parsed.data, user.id);
    refresh();
    return { ok: true as const, message: parsed.data.command === "submit" ? "Satış merkez onayına gönderildi." : parsed.data.command === "cancel" ? "Taslak iptal edildi." : "Taslak kaydedildi.", record };
  } catch (error) {
    reportError("EXTERNAL_SALE_DRAFT_FAILED", error);
    return { ok: false as const, message: error instanceof DraftConflict ? error.message : "Satış kaydedilemedi. Müşteri, stok, fiyat ve ürün seçimlerini kontrol edip tekrar deneyin." };
  }
}

export async function saveSalesCustomer(id: string, _state: { ok: boolean; message: string }, fd: FormData) {
  const user = await requirePermission("orders");
  void _state;
  const parsed = salesCustomerSchema.safeParse({ ...Object.fromEntries(fd), isActive: fd.get("isActive") === "on" });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Müşteri alanlarını kontrol edin." };
  try {
    await prisma.$transaction(async tx => {
      const customer = id ? await tx.salesCustomer.update({ where: { id }, data: parsed.data }) : await tx.salesCustomer.create({ data: parsed.data });
      await tx.auditLog.create({ data: { userId: user.id, action: id ? "SALES_CUSTOMER_UPDATED" : "SALES_CUSTOMER_CREATED", entityType: "SalesCustomer", entityId: customer.id, description: "Harici satış müşteri bilgileri kaydedildi." } });
    });
    revalidatePath("/orders/external/customers"); refresh();
    return { ok: true, message: "Müşteri kaydedildi." };
  } catch (error) {
    reportError("SALES_CUSTOMER_SAVE_FAILED", error);
    return { ok: false, message: error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" ? "Bu vergi numarası veya Paraşüt müşteri kimliği başka bir müşteri kartında kayıtlı." : "Müşteri kaydedilemedi." };
  }
}

export async function externalInvoiceCommand(orderId: string, _state: { ok: boolean; message: string }, fd: FormData) {
  const user = await requirePermission("invoice");
  void _state;
  try {
    const existingId = z.string().regex(/^\d{1,30}$/).safeParse(fd.get("invoiceId"));
    if (fd.get("command") === "match") {
      if (!existingId.success) return { ok: false, message: "Geçerli Paraşüt fatura kimliğini girin." };
      await matchExternalSaleInvoice(orderId, existingId.data, user.id);
    } else if (fd.get("command") === "create") await createExternalSaleInvoice(orderId, user.id);
    else return { ok: false, message: "Geçersiz fatura işlemi." };
    refresh();
    return { ok: true, message: "Paraşüt fatura kaydı sevk edilen ürünlerle eşleştirildi. Resmileştirme durumunu Paraşüt'ten kontrol edin." };
  } catch (error) {
    const reference = reportError("EXTERNAL_SALE_INVOICE_FAILED", error);
    return { ok: false, message: `${error instanceof ExternalSalesError ? error.message : "Fatura işlemi tamamlanamadı."} Takip kodu: ${reference}` };
  }
}

export async function setExternalPayment(orderId: string, fd: FormData) {
  const user = await requirePermission("invoice");
  const status = z.enum(["PAID", "UNPAID"]).parse(fd.get("status"));
  await prisma.$transaction(async tx => {
    await tx.franchiseOrder.update({ where: { id: orderId, orderType: "EXTERNAL_SALE" }, data: { salesPaymentStatus: status, activities: { create: { type: "PAYMENT_STATUS_RECORDED", description: status === "PAID" ? "Tahsil edildi bilgisi manuel kaydedildi; muhasebe kaydı oluşturulmadı." : "Ödeme bekliyor bilgisi kaydedildi.", createdBy: user.id } } } });
  });
  refresh();
}
