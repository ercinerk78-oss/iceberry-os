import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { lockOrder } from "./order-preparation";
import { orderShortageState, type CustomerShortage } from "./order-shortage-tracking";

export class ShortageTrackingError extends Error {}
export async function completeOrderShortage(orderId: string, itemId: string, actor: { id: string; name: string }) {
  return prisma.$transaction(async tx => {
    await lockOrder(tx, orderId);
    if (await tx.shortageSubstitution.findFirst({ where: { sourceItemId: itemId, status: "WAITING" }, select: { id: true } })) throw new ShortageTrackingError("Bu eksik için muadil sevki bekleniyor. Muadil bağlantısından sevkiyatı kontrol edin veya önce bağlantıyı iptal edin.");
    return executeShortageCompletion(tx, orderId, itemId, actor);
  }, { maxWait: 10000, timeout: 30000, isolationLevel: "Serializable" });
}
export async function executeShortageCompletion(tx: Prisma.TransactionClient, orderId: string, itemId: string, actor: { id: string; name: string }) {
  await lockOrder(tx, orderId);
  const order = await tx.franchiseOrder.findUnique({ where: { id: orderId }, select: { id: true, status: true } });
  if (!order || ["DRAFT", "DRAFT_CANCELLED", "CANCELLED", "REJECTED"].includes(order.status)) throw new ShortageTrackingError("Bu siparişte eksik sevk kapatılamaz.");
  await tx.$queryRaw`SELECT id FROM "ShipmentBackorder" WHERE "franchiseOrderItemId" = ${itemId} FOR UPDATE`;
  const item = await tx.franchiseOrderItem.findFirst({ where: { id: itemId, orderId }, include: { shipmentBackorders: true } });
  if (!item) throw new ShortageTrackingError("Ürün bu siparişe ait değil.");
  const state = orderShortageState(item);
  if (state === "completed") return false;
  if (state !== "open") throw new ShortageTrackingError("Bu üründe açık eksik sevk kaydı yok.");
  const completedAt = new Date();
  for (const row of item.shipmentBackorders.filter(row => ["OPEN", "PARTIALLY_FULFILLED"].includes(row.status) && row.outstandingQuantity > 0)) {
    const updated = await tx.shipmentBackorder.updateMany({ where: { id: row.id, status: row.status, outstandingQuantity: row.outstandingQuantity }, data: { status: "FULFILLED", outstandingQuantity: 0, fulfilledQuantity: { increment: row.outstandingQuantity }, fulfilledAt: completedAt, completedById: actor.id } });
    if (!updated.count) throw new ShortageTrackingError("Eksik sevk kaydı değişti. Sayfayı yenileyin.");
  }
  await tx.franchiseOrderItem.update({ where: { id: item.id }, data: { shortShipmentResolvedAt: completedAt, shortShipmentResolvedBy: actor.id } });
  await tx.orderActivity.create({ data: { orderId, type: "SHORT_SHIPMENT_COMPLETED", createdBy: actor.id, description: `${actor.name}: ${item.productName} (${item.sku}) eksik sevk tamamlandı olarak işaretlendi. İlk bildirim: ${item.manualMissingQuantity ?? "belirtilmedi"} ${item.unit}. Takip kaydı kapatıldı; fiziksel stok, sevk ve fatura miktarları değişmedi.` } });
  await tx.auditLog.create({ data: { userId: actor.id, action: "SHORT_SHIPMENT_COMPLETED", entityType: "FranchiseOrderItem", entityId: item.id, description: "Eksik sevk takibi tamamlandı. Fiziksel stok çıkışı oluşturulmadı.", oldValue: JSON.stringify({ manualMissingQuantity: item.manualMissingQuantity, backorders: item.shipmentBackorders }), newValue: JSON.stringify({ completedAt, completedById: actor.id }) } });
  return true;
}

export async function loadCustomerShortages(customer: { branchId?: string; salesCustomerId?: string; excludeOrderId?: string }, db = prisma): Promise<CustomerShortage[]> {
  if (!!customer.branchId === !!customer.salesCustomerId) return [];
  const orderScope: Prisma.FranchiseOrderWhereInput = customer.branchId ? { branchId: customer.branchId } : { orderType: "EXTERNAL_SALE", salesCustomerId: customer.salesCustomerId };
  const liveOrder: Prisma.FranchiseOrderWhereInput = { ...orderScope, status: { notIn: ["DRAFT", "DRAFT_CANCELLED", "CANCELLED", "REJECTED"] }, ...(customer.excludeOrderId ? { id: { not: customer.excludeOrderId } } : {}) };
  const [backorders, flags] = await Promise.all([
    db.shipmentBackorder.findMany({ where: { status: { in: ["OPEN", "PARTIALLY_FULFILLED"] }, outstandingQuantity: { gt: 0 }, OR: [
      { order: liveOrder }, ...(customer.branchId ? [{ branchId: customer.branchId, franchiseOrderId: null }] : []),
    ] }, include: { product: { select: { name: true, sku: true } }, order: { select: { orderNumber: true } } }, orderBy: { createdAt: "asc" }, take: 100 }),
    db.franchiseOrderItem.findMany({ where: { manualShortShipment: true, shortShipmentResolvedAt: null, shippedQuantity: { lt: prisma.franchiseOrderItem.fields.quantity }, OR: [{ manualMissingQuantity: null }, { manualMissingQuantity: { gt: 0 } }], shipmentBackorders: { none: {} }, order: liveOrder }, select: { id: true, productName: true, sku: true, manualMissingQuantity: true, quantity: true, shippedQuantity: true, unit: true, order: { select: { orderNumber: true } } }, orderBy: { createdAt: "asc" }, take: 100 }),
  ]);
  return [
    ...backorders.map(row => ({ id: row.id, productName: row.product.name, sku: row.product.sku, quantity: row.outstandingQuantity, unit: row.unit, orderNumber: row.order?.orderNumber ?? null })),
    ...flags.filter(row => row.shippedQuantity < row.quantity).map(row => ({ id: row.id, productName: row.productName, sku: row.sku, quantity: row.manualMissingQuantity, unit: row.unit, orderNumber: row.order.orderNumber })),
  ];
}
