import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { releaseReservation } from "./stock-service";
import { orderShortageState } from "./order-shortage-tracking";
import { executeShortageCompletion } from "./order-shortage-tracking-service";
import { knownShortageQuantity, sameSubstitutionCustomer, shortageSubstitutionSchema, substitutionShippedQuantity, SubstitutionError, type SubstitutionOptions } from "./shortage-substitution";

type Tx = Prisma.TransactionClient;
const closed = ["DRAFT", "DRAFT_CANCELLED", "CANCELLED", "REJECTED"];
async function lockOrders(tx: Tx, ids: string[]) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "FranchiseOrder" WHERE id IN (${Prisma.join([...new Set(ids)].sort())}) ORDER BY id FOR UPDATE`);
}
async function readSource(tx: Tx, orderId: string, itemId: string, allowClosed = false) {
  const item = await tx.franchiseOrderItem.findFirst({ where: { id: itemId, orderId }, include: { order: true, shipmentBackorders: true } });
  if (!item || (!allowClosed && closed.includes(item.order.status))) throw new SubstitutionError("Geçerli bir merkez siparişi ve eksik ürün seçin.");
  return item;
}
export async function createShortageSubstitution(raw: unknown, actor: { id: string; name: string }) {
  const input = shortageSubstitutionSchema.parse(raw);
  return prisma.$transaction(tx => executeCreateSubstitution(tx, input, actor), { maxWait: 10000, timeout: 30000, isolationLevel: "Serializable" });
}
export async function executeCreateSubstitution(tx: Tx, raw: unknown, actor: { id: string; name: string }) {
    const input = shortageSubstitutionSchema.parse(raw);
    const target = await tx.franchiseOrderItem.findUnique({ where: { id: input.replacementItemId }, select: { orderId: true } });
    if (!target) throw new SubstitutionError("Muadil sipariş kalemi bulunamadı.");
    await lockOrders(tx, [input.sourceOrderId, target.orderId]);
    const source = await readSource(tx, input.sourceOrderId, input.sourceItemId);
    const replacement = await tx.franchiseOrderItem.findUniqueOrThrow({ where: { id: input.replacementItemId }, include: { order: true } });
    if (replacement.orderId === source.orderId || replacement.productId === source.productId || !sameSubstitutionCustomer(source.order, replacement.order) || closed.includes(replacement.order.status)) throw new SubstitutionError("Muadil, aynı müşterinin merkeze gönderilmiş başka siparişindeki farklı bir ürün olmalıdır.");
    if (orderShortageState(source) !== "open") throw new SubstitutionError("Bu üründe açık eksik sevk bulunmuyor.");
    const sourceQuantity = knownShortageQuantity(source);
    if (!sourceQuantity || !Number.isFinite(sourceQuantity) || sourceQuantity <= 0) throw new SubstitutionError("Önce eksik ürün miktarı netleştirilmelidir.");
    if (input.replacementQuantity > replacement.quantity) throw new SubstitutionError("Muadil miktarı yeni siparişteki miktarı aşamaz.");
    const used = await tx.shortageSubstitution.findFirst({ where: { status: { in: ["WAITING", "COMPLETED"] }, OR: [{ sourceItemId: source.id }, { replacementItemId: replacement.id }] } });
    if (used) throw new SubstitutionError("Eski eksik veya muadil sipariş kalemi zaten bir bağlantıda kullanılıyor. Her muadil kalem tek bir eksik sevke bağlanabilir.");
    const plan = await tx.shortageSubstitution.create({ data: { sourceItemId: source.id, replacementItemId: replacement.id, sourceQuantity, replacementQuantity: input.replacementQuantity, note: input.note, createdById: actor.id } });
    const description = `${actor.name}: ${source.order.orderNumber} / ${source.productName} eksik ${sourceQuantity} ${source.unit} yerine ${replacement.order.orderNumber} / ${replacement.productName} ${input.replacementQuantity} ${replacement.unit} bağlandı. Muadil sevki bekleniyor. ${input.note}`;
    for (const orderId of [source.orderId, replacement.orderId]) await tx.orderActivity.create({ data: { orderId, type: "SHORTAGE_SUBSTITUTION_LINKED", description, createdBy: actor.id } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "SHORTAGE_SUBSTITUTION_LINKED", entityType: "ShortageSubstitution", entityId: plan.id, description: input.note, newValue: JSON.stringify({ sourceItemId: source.id, replacementItemId: replacement.id, sourceQuantity, replacementQuantity: input.replacementQuantity }) } });
    await settlePlan(tx, plan.id, actor);
    return plan.id;
}
async function settlePlan(tx: Tx, planId: string, actor: { id: string; name: string }) {
  const plan = await tx.shortageSubstitution.findUniqueOrThrow({ where: { id: planId }, include: { sourceItem: { include: { order: true, shipmentBackorders: true } }, replacementItem: { include: { order: true } } } });
  if (plan.status !== "WAITING") return false;
  const { sourceItem: source, replacementItem: replacement } = plan;
  if (closed.includes(source.order.status) || closed.includes(replacement.order.status) || !sameSubstitutionCustomer(source.order, replacement.order)) return false;
  const proof = await tx.shipmentItem.aggregate({ where: { orderItemId: replacement.id, shipment: { status: { in: ["SHIPPED", "DELIVERED"] } } }, _sum: { shippedQuantity: true } });
  if (substitutionShippedQuantity(replacement, proof._sum.shippedQuantity ?? 0) + 1e-9 < plan.replacementQuantity) return false;
  const state = orderShortageState(source);
  if (!["open", "completed"].includes(state)) return false;
  const outstanding = knownShortageQuantity(source);
  if (state === "open" && outstanding !== null && outstanding > plan.sourceQuantity + 1e-9) return false;
  const reserved = source.reservedQuantity ?? 0;
  if (!Number.isFinite(reserved) || reserved < 0 || reserved > source.quantity - source.shippedQuantity + 1e-9) throw new SubstitutionError("Eski ürünün rezervasyon miktarı tutarsız; depo kontrolü gerekiyor.");
  if (reserved > 0) {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`stock:${source.order.warehouseId}:${source.productId}`}))`;
    const stock = await tx.warehouseStock.findUnique({ where: { warehouseId_productId: { warehouseId: source.order.warehouseId, productId: source.productId } } });
    if (!stock || stock.reservedQuantity + 1e-9 < reserved) throw new SubstitutionError("Eski ürünün depo rezervasyonu siparişle uyuşmuyor; depo kontrolü gerekiyor.");
  }
  await executeShortageCompletion(tx, source.orderId, source.id, actor);
  if (reserved > 0) {
    await releaseReservation(tx, { warehouseId: source.order.warehouseId, productId: source.productId, quantity: reserved, referenceType: "SHORTAGE_SUBSTITUTION", referenceId: plan.id, performedById: actor.id, description: "Muadil ürün sevki tamamlandı; eski ürüne ait kalan rezervasyon serbest bırakıldı. Fiziksel stok değişmedi." });
    await tx.franchiseOrderItem.update({ where: { id: source.id }, data: { reservedQuantity: 0 } });
  }
  await tx.shortageSubstitution.update({ where: { id: plan.id }, data: { status: "COMPLETED", completedAt: new Date(), completedById: actor.id } });
  const description = `Muadil ürünle tamamlandı: ${source.order.orderNumber} / ${source.productName} (${plan.sourceQuantity} ${source.unit}) yerine ${replacement.order.orderNumber} / ${replacement.productName} (${plan.replacementQuantity} ${replacement.unit}) fiilen sevk edildi. Ek fiziksel stok çıkışı veya fatura oluşturulmadı; eski ürünün varsa kalan rezervasyonu serbest bırakıldı.`;
  for (const orderId of [source.orderId, replacement.orderId]) await tx.orderActivity.create({ data: { orderId, type: "SHORTAGE_SUBSTITUTION_COMPLETED", description, createdBy: actor.id } });
  await tx.auditLog.create({ data: { userId: actor.id, action: "SHORTAGE_SUBSTITUTION_COMPLETED", entityType: "ShortageSubstitution", entityId: plan.id, description } });
  return true;
}
export async function changeShortageSubstitution(id: string, command: "check" | "cancel", actor: { id: string; name: string }) {
  return prisma.$transaction(async tx => {
    const initial = await tx.shortageSubstitution.findUnique({ where: { id }, include: { sourceItem: { select: { orderId: true } }, replacementItem: { select: { orderId: true } } } });
    if (!initial) throw new SubstitutionError("Muadil bağlantısı bulunamadı.");
    await lockOrders(tx, [initial.sourceItem.orderId, initial.replacementItem.orderId]);
    const plan = await tx.shortageSubstitution.findUniqueOrThrow({ where: { id } });
    if (command === "check") return settlePlan(tx, id, actor);
    if (plan.status !== "WAITING") throw new SubstitutionError("Yalnız bekleyen muadil bağlantısı iptal edilebilir. Tamamlanmış bağlantı yeniden kullanılamaz.");
    await tx.shortageSubstitution.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    for (const orderId of [initial.sourceItem.orderId, initial.replacementItem.orderId]) await tx.orderActivity.create({ data: { orderId, type: "SHORTAGE_SUBSTITUTION_CANCELLED", description: `${actor.name}: muadil bağlantısı iptal edildi. Eski eksik sevk açık kaldı; stok değişmedi.`, createdBy: actor.id } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "SHORTAGE_SUBSTITUTION_CANCELLED", entityType: "ShortageSubstitution", entityId: id, description: "Bekleyen muadil bağlantısı iptal edildi; stok ve fatura değişmedi." } });
    return false;
  }, { maxWait: 10000, timeout: 30000, isolationLevel: "Serializable" });
}

export async function lockShipmentSubstitutionOrders(tx: Tx, orderId: string) {
  const plans = await tx.shortageSubstitution.findMany({ where: { status: "WAITING", replacementItem: { orderId } }, select: { sourceItem: { select: { orderId: true } } } });
  const ids = [orderId, ...plans.map(plan => plan.sourceItem.orderId)];
  await lockOrders(tx, ids);
  const current = await tx.shortageSubstitution.findMany({ where: { status: "WAITING", replacementItem: { orderId } }, select: { sourceItem: { select: { orderId: true, productId: true, reservedQuantity: true, order: { select: { warehouseId: true } } } } } });
  if (current.some(plan => !ids.includes(plan.sourceItem.orderId))) throw new SubstitutionError("Muadil bağlantısı eş zamanlı değişti. Sevkiyatı yeniden onaylayın; stok işlemi yapılmadı.");
  if (current.some(plan => plan.sourceItem.reservedQuantity > 0)) {
    const target = await tx.franchiseOrder.findUniqueOrThrow({ where: { id: orderId }, select: { warehouseId: true, items: { select: { productId: true } } } });
    const keys = [...target.items.map(item => `stock:${target.warehouseId}:${item.productId}`), ...current.filter(plan => plan.sourceItem.reservedQuantity > 0).map(plan => `stock:${plan.sourceItem.order.warehouseId}:${plan.sourceItem.productId}`)];
    for (const key of [...new Set(keys)].sort()) await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${key}))`;
  }
  const replaced = await tx.shortageSubstitution.findMany({ where: { status: { in: ["WAITING", "COMPLETED"] }, sourceItem: { orderId } }, select: { sourceItem: { select: { id: true, preparedQuantity: true, shippedQuantity: true } } } });
  if (replaced.some(plan => plan.sourceItem.preparedQuantity > plan.sourceItem.shippedQuantity + 1e-9)) throw new SubstitutionError("Muadil bağlantısı bulunan asıl ürün tekrar sevk edilemez. Bekleyen bağlantıyı iptal edin veya hazırlık miktarını kontrol edin.");
}
export async function settleShipmentSubstitutions(tx: Tx, orderId: string, actorId?: string) {
  const plans = await tx.shortageSubstitution.findMany({ where: { status: "WAITING", replacementItem: { orderId } }, orderBy: { id: "asc" }, select: { id: true, createdById: true } });
  for (const plan of plans) await settlePlan(tx, plan.id, { id: actorId ?? plan.createdById, name: "Sevkiyat onayı" });
}

export async function getSubstitutionOptions(orderId: string, itemId: string, query: string): Promise<SubstitutionOptions> {
  const source = await readSource(prisma as unknown as Tx, orderId, itemId, true);
  const existing = await prisma.shortageSubstitution.findFirst({ where: { sourceItemId: itemId, status: { in: ["WAITING", "COMPLETED"] } }, include: { replacementItem: { include: { order: { select: { orderNumber: true } } } } } });
  const scope: Prisma.FranchiseOrderWhereInput | null = source.order.orderType === "EXTERNAL_SALE" && source.order.salesCustomerId ? { orderType: "EXTERNAL_SALE", salesCustomerId: source.order.salesCustomerId } : source.order.orderType === "FRANCHISE_SALE" && source.order.branchId ? { orderType: "FRANCHISE_SALE", branchId: source.order.branchId } : null;
  if (!scope && !existing) throw new SubstitutionError("Bu eski siparişte şube veya perakende müşteri bağlantısı doğrulanamadı. Önce müşteri bağlantısı düzeltilmelidir.");
  const orders = scope && !closed.includes(source.order.status) && query.trim().length >= 3 ? await prisma.franchiseOrder.findMany({ where: { AND: [scope, { id: { not: orderId } }], status: { notIn: closed }, orderNumber: { contains: query.trim().slice(0, 100), mode: "insensitive" } }, select: { id: true, orderNumber: true, items: { where: { productId: { not: source.productId }, replacementSubstitutions: { none: { status: { in: ["WAITING", "COMPLETED"] } } } }, select: { id: true, productName: true, sku: true, quantity: true, shippedQuantity: true, unit: true } } }, orderBy: { createdAt: "desc" }, take: 20 }) : [];
  return { source: { productName: source.productName, quantity: knownShortageQuantity(source), unit: source.unit }, plan: existing ? { id: existing.id, status: existing.status, sourceQuantity: existing.sourceQuantity, replacementQuantity: existing.replacementQuantity, note: existing.note, orderNumber: existing.replacementItem.order.orderNumber, productName: existing.replacementItem.productName, unit: existing.replacementItem.unit, shippedQuantity: existing.replacementItem.shippedQuantity } : null, orders: orders.filter(order => order.items.length) };
}
