import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { productPriceChangeSchema, ProductPricingError, type ProductPriceChange } from "./product-pricing";

export async function changeProductPrices(raw: ProductPriceChange, userId: string) {
  const input = productPriceChangeSchema.parse(raw);
  return prisma.$transaction(async db => {
    const product = await db.product.findFirst({ where: { id: input.productId, archivedAt: null },
      select: { id: true, name: true, sku: true, purchasePrice: true, salePrice: true, currency: true, updatedAt: true } });
    if (!product) throw new ProductPricingError("Ürün bulunamadı veya pasife alınmış.");
    if (product.updatedAt.toISOString() !== input.expectedUpdatedAt) throw new ProductPricingError("Ürün başka bir işlemde güncellendi. Sayfayı yenileyip fiyatları kontrol edin.");
    if (product.purchasePrice === input.purchasePrice && product.salePrice === input.salePrice) {
      return { changed: false, updatedAt: product.updatedAt.toISOString() };
    }
    const updatedAt = new Date(Math.max(Date.now(), product.updatedAt.getTime() + 1));
    const updated = await db.product.updateMany({
      where: { id: product.id, archivedAt: null, updatedAt: product.updatedAt },
      data: { purchasePrice: input.purchasePrice, salePrice: input.salePrice, updatedAt },
    });
    if (updated.count !== 1) throw new ProductPricingError("Ürün eş zamanlı güncellendi. Sayfayı yenileyin.");
    await db.auditLog.create({ data: { userId, action: "PRODUCT_PRICES_MANUALLY_UPDATED", entityType: "Product",
      entityId: product.id, description: `${product.name} (${product.sku}) KDV hariç alış ve satış birim fiyatları güncellendi. Stok ve geçmiş belgeler değiştirilmedi.`,
      oldValue: JSON.stringify({ purchasePrice: product.purchasePrice, salePrice: product.salePrice, currency: product.currency }),
      newValue: JSON.stringify({ purchasePrice: input.purchasePrice, salePrice: input.salePrice, currency: product.currency }) } });
    return { changed: true, updatedAt: updatedAt.toISOString() };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
