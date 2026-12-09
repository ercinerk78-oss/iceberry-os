import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { REQUESTED_TEST_ORDERS, testOrderCleanupBlock } from "./test-order-cleanup-policy";

async function inspect(db: Prisma.TransactionClient) {
  const orders = await db.franchiseOrder.findMany({
    where: { orderNumber: { in: [...REQUESTED_TEST_ORDERS] } },
    include: {
      items: { include: { _count: { select: { pickingScans: true, pickingItems: true, shipmentItems: true,
        returnItems: true, shipmentBackorders: true, sourceSubstitutions: true, replacementSubstitutions: true } } } },
      shipment: true, activities: true,
      _count: { select: { pickingScans: true, pickingLists: true, returnRequests: true,
        deliveryIssues: true, backorders: true, supplyAlerts: true } },
    }, orderBy: { orderNumber: "asc" },
  });
  return Promise.all(orders.map(async order => {
    const references = [order.id, order.orderNumber, ...order.items.map(item => item.id)];
    const stockMovementCount = await db.stockMovement.count({ where: { referenceId: { in: references } } });
    const block = testOrderCleanupBlock({ ...order, stockMovementCount,
      relatedCount: Object.values(order._count).reduce((sum, count) => sum + count, 0),
      items: order.items.map(item => ({ ...item,
        relatedCount: Object.values(item._count).reduce((sum, count) => sum + count, 0) })),
    });
    return { order, block };
  }));
}

export async function inspectRequestedTestOrders() {
  return inspect(prisma);
}

export async function deleteRequestedTestOrders(userId: string) {
  return prisma.$transaction(async db => {
    // Lock the exact allowlisted orders; all checks and deletes share one transaction.
    await db.$queryRaw(Prisma.sql`SELECT "id" FROM "FranchiseOrder"
      WHERE "orderNumber" IN (${Prisma.join([...REQUESTED_TEST_ORDERS])}) ORDER BY "id" FOR UPDATE`);
    const inspected = await inspect(db);
    if (inspected.some(entry => entry.block)) throw new Error("Bağlı işlem bulunan sipariş var; hiçbir sipariş silinmedi.");
    for (const { order } of inspected) {
      await db.auditLog.create({ data: { userId, action: "TEST_ORDER_PERMANENTLY_DELETED",
        entityType: "FranchiseOrder", entityId: order.id,
        description: `${order.orderNumber}: kullanıcının açık talebiyle deneme siparişi silindi. Stok değiştirilmedi.`,
        oldValue: JSON.stringify(order) } });
      await db.orderActivity.deleteMany({ where: { orderId: order.id } });
      await db.franchiseOrderItem.deleteMany({ where: { orderId: order.id } });
      await db.franchiseOrder.delete({ where: { id: order.id } });
    }
    return inspected.length;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
