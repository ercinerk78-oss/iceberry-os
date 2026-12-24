import { Prisma } from "@prisma/client";
import { marginMonth, marginRowsSchema, type MarginStockRow } from "./product-margin";

export async function loadMarginStocks(tx: Prisma.TransactionClient): Promise<MarginStockRow[]> {
  const stocks = await tx.warehouseStock.findMany({ where: { quantity: { not: 0 }, product: { isActive: true, archivedAt: null }, warehouse: { isActive: true, archivedAt: null } },
    include: { product: { select: { id: true, name: true, unit: true, purchasePrice: true, salePrice: true, vatRate: true, currency: true } }, warehouse: { select: { id: true, name: true } } }, orderBy: { product: { name: "asc" } } });
  return marginRowsSchema.parse(stocks.map(row => ({ productId: row.productId, name: row.product.name, unit: row.product.unit,
    warehouseId: row.warehouseId, warehouseName: row.warehouse.name, quantity: row.quantity,
    purchasePrice: row.product.purchasePrice > 0 ? row.product.purchasePrice : null, averageCost: row.averageCost,
    salePrice: row.product.salePrice, vatRate: row.product.vatRate, currency: row.product.currency })));
}

export async function captureMarginSnapshot(tx: Prisma.TransactionClient, id: string, userId: string, now = new Date()) {
  const existing = await tx.productMarginSnapshot.findUnique({ where: { id } });
  if (existing) {
    if (existing.createdById !== userId) throw new Error("Kayıt kimliği başka bir kullanıcıya ait.");
    return existing;
  }
  const rows = await loadMarginStocks(tx);
  if (!rows.length) throw new Error("Kaydedilecek fiziksel stok bulunmuyor.");
  const saved = await tx.productMarginSnapshot.create({ data: { id, month: marginMonth(now), capturedAt: now, createdById: userId, rows: rows as unknown as Prisma.InputJsonValue } });
  await tx.auditLog.create({ data: { userId, action: "PRODUCT_MARGIN_SNAPSHOT_CAPTURED", entityType: "ProductMarginSnapshot", entityId: saved.id,
    description: `${saved.month} ürün marjı kaydı saklandı. Stok ve ürün fiyatları değiştirilmedi.` } });
  return saved;
}
