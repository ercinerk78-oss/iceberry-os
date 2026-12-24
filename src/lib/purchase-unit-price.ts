import { Prisma } from "@prisma/client";
import { z } from "zod";
import { calculatePurchaseLine, calculatePurchaseTotals } from "./procurement";

export const purchaseUnitPriceSchema = z.object({
  itemId: z.string().min(1), unitPrice: z.number().finite().min(0).max(1e9),
  version: z.string().datetime(), productVersion: z.string().datetime(),
}).strict();

export async function updatePurchaseUnitPriceInTx(tx: Prisma.TransactionClient, raw: z.infer<typeof purchaseUnitPriceSchema>, userId: string) {
  const input = purchaseUnitPriceSchema.parse(raw);
  const parent = await tx.purchaseOrderItem.findUniqueOrThrow({ where: { id: input.itemId }, select: { purchaseOrderId: true } });
  await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${parent.purchaseOrderId} FOR UPDATE`;
  const item = await tx.purchaseOrderItem.findUniqueOrThrow({ where: { id: input.itemId }, include: { purchaseOrder: true, product: true } });
  if (item.purchaseOrder.status === "CANCELLED") throw new Error("İptal edilen siparişin fiyatı değiştirilemez.");
  if (await tx.externalInvoice.count({ where: { purchaseOrderId: parent.purchaseOrderId } })) throw new Error("Siparişe bağlı fatura var. Önce muhasebe mutabakatı yapılmalıdır.");
  if (item.updatedAt.toISOString() !== input.version || item.product.updatedAt.toISOString() !== input.productVersion) throw new Error("Sipariş veya ürün başka bir işlemde güncellendi. Sayfayı yenileyin.");
  if (item.product.currency !== item.purchaseOrder.currency || item.unit !== item.product.unit) throw new Error("Sipariş ve ürünün para birimi veya stok birimi farklı; alış fiyatı otomatik aktarılamaz.");
  const unitPrice = new Prisma.Decimal(input.unitPrice).toDecimalPlaces(2);
  const amounts = calculatePurchaseLine({ quantity: item.orderedQuantity, unitPrice: unitPrice.toNumber(), vatRate: item.vatRate.toNumber(), discountRate: item.discountRate.toNumber() });
  await tx.purchaseOrderItem.update({ where: { id: item.id }, data: {
    unitPrice, lineSubtotal: new Prisma.Decimal(amounts.lineSubtotal), lineDiscount: new Prisma.Decimal(amounts.lineDiscount),
    lineVat: new Prisma.Decimal(amounts.lineVat), lineTotal: new Prisma.Decimal(amounts.lineTotal),
  } });
  const productUpdated = await tx.product.updateMany({ where: { id: item.productId, updatedAt: item.product.updatedAt }, data: { purchasePrice: unitPrice.toNumber() } });
  if (productUpdated.count !== 1) throw new Error("Ürün eş zamanlı güncellendi. Sayfayı yenileyin.");
  const items = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: parent.purchaseOrderId } });
  const totals = calculatePurchaseTotals(items.map(line => ({ lineSubtotal: line.lineSubtotal.toNumber(), lineDiscount: line.lineDiscount.toNumber(), lineVat: line.lineVat.toNumber(), lineTotal: line.lineTotal.toNumber() })));
  await tx.purchaseOrder.update({ where: { id: parent.purchaseOrderId }, data: {
    subtotal: new Prisma.Decimal(totals.subtotal), discountTotal: new Prisma.Decimal(totals.discountTotal),
    vatTotal: new Prisma.Decimal(totals.vatTotal), grandTotal: new Prisma.Decimal(totals.grandTotal),
  } });
  await tx.auditLog.create({ data: { userId, action: "PURCHASE_UNIT_PRICE_UPDATED", entityType: "PurchaseOrderItem", entityId: item.id,
    description: "Sipariş birim fiyatı ve ürün alış fiyatı güncellendi. Stok miktarları ve geçmiş hareket maliyetleri değiştirilmedi.",
    oldValue: JSON.stringify({ unitPrice: item.unitPrice.toString(), purchasePrice: item.product.purchasePrice }),
    newValue: JSON.stringify({ unitPrice: unitPrice.toString(), purchasePrice: unitPrice.toNumber() }) } });
  return parent.purchaseOrderId;
}
