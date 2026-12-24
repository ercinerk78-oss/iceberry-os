import type { Prisma } from "@prisma/client";
import { assertCountEditable, countItemSchema } from "./stock-count";
import { countWarehouseOptions, HOTEL_COUNT_WAREHOUSE, isHotelCountProduct, isHotelCountWarehouse } from "./count-warehouse-catalog";

export async function executeStockCountTransaction(tx: Prisma.TransactionClient, data: FormData, userId: string) {
  const command = String(data.get("command"));
  if (command === "create") {
    const date = String(data.get("date"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error("Geçerli bir tarih seçin.");
    const requestedWarehouse = String(data.get("warehouseId") || "");
    if (!requestedWarehouse) throw new Error("Sayım için depo seçmelisiniz.");
    const available = countWarehouseOptions(await tx.warehouse.findMany());
    if (!available.central) throw new Error("Merkez Depo kaydı güvenli eşleştirilemedi. Depo tanımlarını kontrol edin.");
    let warehouseId = requestedWarehouse;
    if (requestedWarehouse === HOTEL_COUNT_WAREHOUSE) {
      const hotel = available.hotel ?? await tx.warehouse.upsert({ where: { name: "Otel Depo" }, create: { name: "Otel Depo", code: "OTEL-DEPO", type: "HOTEL", city: available.central.city, createdById: userId }, update: {} });
      if (!hotel.isActive || hotel.archivedAt) throw new Error("Otel Depo pasif; depo kaydını kontrol edin.");
      warehouseId = hotel.id;
    } else if (!available.options.some(row => row.id === requestedWarehouse)) throw new Error("Merkez Depo veya Otel Depo seçmelisiniz.");
    const label = warehouseId === available.central.id ? "Merkez Depo" : "Otel Depo";
    return (await tx.stockCount.create({ data: { warehouseId, title: `${date} ${label} Sayımı`, startedAt: new Date(`${date}T12:00:00+03:00`), assignedUserId: userId } })).id;
  }
  const countId = String(data.get("id") || "");
  await tx.$queryRaw`SELECT id FROM "StockCount" WHERE id = ${countId} FOR UPDATE`;
  const count = await tx.stockCount.findUnique({ where: { id: countId }, include: { warehouse: { select: { name: true, code: true } } } });
  if (!count) throw new Error("Sayım bulunamadı.");
  assertCountEditable(count.status);
  if (command === "approve") {
    if (!await tx.stockCountItem.count({ where: { stockCountId: countId } })) throw new Error("Önce sayıma ürün ekleyin.");
    if (await tx.stockCountItem.count({ where: { stockCountId: countId, countedQuantity: null } })) throw new Error("Tüm kalemlerin miktarlarını girin.");
    await tx.stockCount.update({ where: { id: countId }, data: { status: "APPROVED", completedAt: new Date(), approvedAt: new Date(), approvedById: userId } });
  } else if (command === "item") {
    if (!String(data.get("quantity") || "").trim()) throw new Error("Miktar girin.");
    const item = countItemSchema.parse({ productId: data.get("productId"), quantity: Number(data.get("quantity")) });
    const product = await tx.product.findUnique({ where: { id: item.productId } });
    if (!product) throw new Error("Ürün bulunamadı.");
    if (isHotelCountWarehouse(count.warehouse) && !isHotelCountProduct(product)) throw new Error("Bu ürün Otel Depo sayım listesinde değil.");
    const key = { stockCountId: countId, productId: item.productId };
    const existing = await tx.stockCountItem.findUnique({ where: { stockCountId_productId: key } });
    const stock = await tx.warehouseStock.findUnique({ where: { warehouseId_productId: { warehouseId: count.warehouseId, productId: item.productId } } });
    const expectedQuantity = existing?.expectedQuantity ?? stock?.quantity ?? 0;
    await tx.stockCountItem.upsert({ where: { stockCountId_productId: key }, create: { ...key, expectedQuantity, countedQuantity: item.quantity, differenceQuantity: item.quantity - expectedQuantity }, update: { countedQuantity: item.quantity, differenceQuantity: item.quantity - expectedQuantity } });
  } else if (command === "remove") {
    await tx.stockCountItem.deleteMany({ where: { stockCountId: countId, productId: String(data.get("productId")) } });
  } else throw new Error("Geçersiz işlem.");
  return countId;
}
