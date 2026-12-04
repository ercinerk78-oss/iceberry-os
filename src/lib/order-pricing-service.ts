import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { lockOrder } from "./order-preparation";
import { OrderPricingError, orderPriceChangeSchema, priceEditBlockReason, repriceOrderLines } from "./order-pricing";

export async function changeOrderPrices(raw: unknown, actor: { id: string; name: string }) {
  const input = orderPriceChangeSchema.parse(raw);
  return prisma.$transaction(tx => executeOrderPriceChange(tx, input, actor), { maxWait: 10000, timeout: 30000, isolationLevel: "Serializable" });
}
export async function executeOrderPriceChange(tx: Prisma.TransactionClient, raw: unknown, actor: { id: string; name: string }) {
  const input = orderPriceChangeSchema.parse(raw);
  await lockOrder(tx, input.orderId);
  const order = await tx.franchiseOrder.findUnique({ where: { id: input.orderId }, include: { items: true } });
  if (!order) throw new OrderPricingError("Sipariş bulunamadı.");
  const blocked = priceEditBlockReason(order);
  if (blocked) throw new OrderPricingError(blocked);
  if (order.updatedAt.toISOString() !== input.expectedUpdatedAt) throw new OrderPricingError("Sipariş başka bir işlemle güncellendi. Sayfayı yenileyip fiyatları tekrar kontrol edin.");
  const [invoice, attempt] = await Promise.all([
    tx.externalInvoice.findFirst({ where: { orderId: order.id }, select: { id: true } }),
    tx.integrationEvent.findFirst({ where: { provider: "PARASUT", direction: "OUTBOUND", OR: [{ internalEntityId: order.id }, { externalEntityId: order.id }] }, select: { id: true } }),
  ]);
  if (invoice || attempt) throw new OrderPricingError("Bu sipariş için fatura kaydı veya fatura denemesi var. Fiyat değişikliğinden önce muhasebe kontrolü gerekir.");
  const updated = repriceOrderLines(order.items, input.items);
  if (order.items.some(item => input.items.find(line => line.id === item.id)!.expectedUnitPrice !== item.unitPrice)) throw new OrderPricingError("Sipariş fiyatları başka bir işlemle değişti. Sayfayı yenileyip tekrar kontrol edin.");
  const changes = updated.lines.filter(line => order.items.find(item => item.id === line.id)!.unitPrice !== line.unitPrice);
  if (!changes.length) return { changed: false, updatedAt: order.updatedAt.toISOString(), grandTotal: order.grandTotal };
  const before = { subtotal: order.subtotal, vatTotal: order.vatTotal, grandTotal: order.grandTotal, currency: order.currency, items: order.items.map(item => ({ id: item.id, sku: item.sku, quantity: item.quantity, unitPrice: item.unitPrice, vatRate: item.vatRate, lineSubtotal: item.lineSubtotal, lineVat: item.lineVat, lineTotal: item.lineTotal })) };
  for (const line of updated.lines) {
    const { id, ...data } = line;
    await tx.franchiseOrderItem.update({ where: { id }, data });
  }
  const format = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 6 });
  const detail = changes.map(line => { const old = order.items.find(item => item.id === line.id)!; return `${old.sku}: ${format(old.unitPrice)} -> ${format(line.unitPrice)}`; }).join("; ");
  const saved = await tx.franchiseOrder.update({ where: { id: order.id }, data: {
    subtotal: updated.subtotal, vatTotal: updated.vatTotal, grandTotal: updated.grandTotal,
    activities: { create: { type: "ORDER_PRICES_UPDATED", createdBy: actor.id, description: `${actor.name} sipariş fiyatlarını güncelledi. KDV dahil toplam: ${format(order.grandTotal)} -> ${format(updated.grandTotal)} ${order.currency}. ${detail}. Açıklama: ${input.reason}` } },
  } });
  await tx.auditLog.create({ data: { userId: actor.id, action: "ORDER_PRICES_UPDATED", entityType: "FranchiseOrder", entityId: order.id, description: input.reason, oldValue: JSON.stringify(before), newValue: JSON.stringify(updated) } });
  return { changed: true, updatedAt: saved.updatedAt.toISOString(), grandTotal: saved.grandTotal };
}
