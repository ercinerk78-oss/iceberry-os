import type { Prisma } from "@prisma/client";

export async function lockOrder(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "FranchiseOrder" WHERE id = ${id} FOR UPDATE`;
}

export function assertPickingEditable(order: { status: string }) {
  if (!["APPROVED", "STOCK_RESERVED", "WAREHOUSE_QUEUE", "PREPARING", "READY"].includes(order.status)) {
    throw new Error("Bu sipariş depo hazırlığı için uygun durumda değil. Sayfayı yenileyin.");
  }
}

export type PreparationLine = { id: string; preparedQuantity: number; missingQuantity: number };

export async function executeOrderQueue(tx: Prisma.TransactionClient, id: string) {
  await lockOrder(tx, id);
  const order = await tx.franchiseOrder.findUnique({ where: { id } });
  if (!order) throw new Error("Sipariş bulunamadı.");
  if (["WAREHOUSE_QUEUE", "PREPARING", "READY", "BACKORDER_PENDING", "SHIPPED", "DELIVERED"].includes(order.status)) return order;
  if (!["APPROVED", "STOCK_RESERVED"].includes(order.status)) throw new Error("Onaylanmamış veya kapalı sipariş depo sırasına alınamaz.");
  return tx.franchiseOrder.update({ where: { id }, data: {
    status: "WAREHOUSE_QUEUE", activities: { create: { type: "STATUS_CHANGED", description: "Sipariş depo sırasına alındı." } },
  } });
}

export async function executeOrderPreparation(tx: Prisma.TransactionClient, id: string, items: PreparationLine[]) {
  await lockOrder(tx, id);
  const order = await tx.franchiseOrder.findUnique({ where: { id }, include: { items: true } });
  if (!order) throw new Error("Sipariş bulunamadı.");
  assertPickingEditable(order);
  if (!items.length || new Set(items.map(item => item.id)).size !== items.length) throw new Error("Hazırlık kalemlerini kontrol edin.");
  for (const item of items) {
    const original = order.items.find(line => line.id === item.id);
    if (!original) throw new Error("Ürün kalemi bu siparişe ait değil.");
    if (![item.preparedQuantity, item.missingQuantity].every(value => Number.isFinite(value) && value >= 0)
      || item.preparedQuantity + item.missingQuantity > original.quantity + 0.000001
      || item.preparedQuantity < original.shippedQuantity) throw new Error("Hazırlanan ve eksik miktarları kontrol edin.");
  }
  for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
    await tx.franchiseOrderItem.update({ where: { id: item.id }, data: {
      preparedQuantity: item.preparedQuantity, pickedQuantity: item.preparedQuantity,
      packedQuantity: item.preparedQuantity, missingQuantity: item.missingQuantity,
    } });
  }
  return tx.franchiseOrder.update({ where: { id }, data: {
    status: "PREPARING", readyToShipAt: null, packedAt: null,
    pickingStartedAt: order.pickingStartedAt ?? new Date(),
    activities: { create: { type: "ORDER_PICKING_STARTED", description: "Depo hazırlık miktarları güncellendi." } },
  } });
}
