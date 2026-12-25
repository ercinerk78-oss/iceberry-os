"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCentralOrderMutationPermission } from "@/lib/auth";
import { completeOrderShortage, ShortageTrackingError } from "@/lib/order-shortage-tracking-service";
import { reportError } from "@/lib/error-reporting";

export async function finishOrderShortage(raw: unknown): Promise<{ ok: boolean; message: string }> {
  const user = await requireCentralOrderMutationPermission();
  const parsed = z.object({ orderId: z.string().min(1).max(100), itemId: z.string().min(1).max(100), confirmed: z.literal(true) }).strict().safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Eksik sevk tamamlama onayı eksik." };
  try {
    await completeOrderShortage(parsed.data.orderId, parsed.data.itemId, { id: user.id, name: user.name });
    for (const path of ["/orders", "/orders/admin", `/orders/admin/${parsed.data.orderId}`, "/warehouse/orders", "/warehouse/shipments"]) revalidatePath(path);
    return { ok: true, message: "Eksik sevk tamamlandı. Stok ve fatura değişmedi." };
  } catch (error) {
    if (error instanceof ShortageTrackingError) return { ok: false, message: error.message };
    reportError("ORDER_SHORTAGE_COMPLETION_FAILED", error);
    return { ok: false, message: "Kayıt güncellenemedi veya eş zamanlı değişti. Sayfayı yenileyin." };
  }
}
