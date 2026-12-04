"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { orderPriceChangeSchema, OrderPricingError } from "@/lib/order-pricing";
import { changeOrderPrices } from "@/lib/order-pricing-service";

export async function saveOrderPrices(raw: unknown): Promise<{ ok: boolean; message: string; updatedAt?: string }> {
  const user = await requirePermission("order_admin");
  const input = orderPriceChangeSchema.safeParse(raw);
  if (!input.success) return { ok: false, message: "Birim fiyatları ve en az 3 karakterlik değişiklik açıklamasını kontrol edin." };
  try {
    const result = await changeOrderPrices(input.data, { id: user.id, name: user.name });
    for (const path of ["/orders", "/orders/admin", `/orders/admin/${input.data.orderId}`, `/orders/external/${input.data.orderId}`, "/warehouse/orders", "/warehouse/profitability"]) revalidatePath(path);
    return { ok: true, message: result.changed ? "Sipariş fiyatları ve toplamları güncellendi. Ürün kartı, adet ve stok değişmedi." : "Fiyat değişikliği bulunamadı.", updatedAt: result.updatedAt };
  } catch (error) {
    if (error instanceof OrderPricingError) return { ok: false, message: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return { ok: false, message: "Sipariş eş zamanlı güncellendi. Sayfayı yenileyerek tekrar kontrol edin." };
    const reference = randomUUID();
    console.error("Order price change failed", { reference, code: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "UNKNOWN" });
    return { ok: false, message: `Fiyatlar kaydedilemedi. Yeniden deneyin. Hata referansı: ${reference}` };
  }
}
