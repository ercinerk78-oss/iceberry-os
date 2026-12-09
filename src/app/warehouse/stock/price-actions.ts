"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { reportError } from "@/lib/error-reporting";
import { productPriceChangeSchema, ProductPricingError } from "@/lib/product-pricing";
import { changeProductPrices } from "@/lib/product-pricing-service";

export async function saveProductPrices(raw: unknown): Promise<{ ok: boolean; message: string; updatedAt?: string }> {
  const user = await requirePermission("stock_manage");
  const input = productPriceChangeSchema.safeParse(raw);
  if (!input.success) return { ok: false, message: "Alış ve satış fiyatlarını kontrol edin. Fiyatlar sıfır veya pozitif olmalı." };
  try {
    const result = await changeProductPrices(input.data, user.id);
    for (const path of ["/warehouse/stock", "/warehouse/profitability", "/orders", "/procurement", "/warehouse/purchase-requests", "/warehouse/goods-receipts"]) revalidatePath(path);
    return { ok: true, message: result.changed ? "Alış ve satış fiyatları kaydedildi. Stok miktarı ve geçmiş işlemler değişmedi." : "Fiyat değişikliği bulunamadı.", updatedAt: result.updatedAt };
  } catch (error) {
    if (error instanceof ProductPricingError) return { ok: false, message: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return { ok: false, message: "Ürün eş zamanlı güncellendi. Sayfayı yenileyip tekrar deneyin." };
    const reference = reportError("PRODUCT_PRICE_UPDATE_FAILED", error);
    return { ok: false, message: `Fiyatlar kaydedilemedi. Hata referansı: ${reference}` };
  }
}
