import { upsertShipmentBackorder } from "@/lib/backorders";
import { ORDER_FINANCIAL_STATUSES } from "@/lib/integrations/constants";
import { ParasutInvoiceService } from "@/lib/integrations/parasut/invoice-service";
import { nextPickedQuantity } from "@/lib/product-barcodes";
import { prisma } from "@/lib/prisma";
import { releaseReservation, shipReservedStock } from "@/lib/stock-service";
import { executeOrderApproval, ORDER_APPROVAL_TRANSACTION_OPTIONS } from "@/lib/order-approval";
import { orderSchema } from "@/lib/validations/order";
import { orderNumber } from "@/lib/warehouse";
import { assertOrderLineStock } from "@/lib/order-stock-check";
import { assertPickingEditable, executeOrderPreparation, executeOrderQueue, lockOrder } from "@/lib/order-preparation";
import { isSalesOrder } from "@/lib/external-sales";
import { createExternalSaleInvoice } from "@/lib/external-sales-invoicing";
import { lockShipmentSubstitutionOrders, settleShipmentSubstitutions } from "@/lib/shortage-substitution-service";

type Input = Parameters<typeof orderSchema.parse>[0];

export const MANUAL_PICKING_REASONS = {
  DAMAGED_BARCODE: "Barkod hasarlı",
  UNREADABLE_BARCODE: "Barkod okunmuyor",
  TEMPORARY_NO_BARCODE: "Geçici barkodsuz ürün",
  SYSTEM_ISSUE: "Sistem problemi",
  OTHER: "Diğer",
} as const;

const manualReasonKeys = Object.keys(MANUAL_PICKING_REASONS);

export async function createOrder(input: Input) {
  const data = orderSchema.parse(input);

  return prisma.$transaction(async (tx) => {
    const branch = data.branchId ? await tx.branch.findFirst({
      where: { id: data.branchId, archivedAt: null },
      select: { franchisee: { select: { id: true, archivedAt: true } } },
    }) : null;
    if (data.branchId && !branch) throw new Error("Seçilen şube bulunamadı.");
    const franchiseeId = branch
      ? (branch.franchisee?.archivedAt === null ? branch.franchisee.id : null)
      : data.franchiseeId ?? null;
    if (!branch && (!franchiseeId || !await tx.franchisee.findFirst({ where: { id: franchiseeId, archivedAt: null }, select: { id: true } }))) {
      throw new Error("Seçilen şube grubu bulunamadı.");
    }
    const products = await tx.product.findMany({
      where: { id: { in: data.items.map((item) => item.productId) }, isActive: true, archivedAt: null },
    });

    if (products.length !== data.items.length) {
      throw new Error("Sepette artık satışta olmayan ürün var.");
    }
    const currency = products[0].currency;
    if (products.some((product) => product.currency !== currency)) {
      throw new Error("Farklı para birimindeki ürünler ayrı sipariş verilmelidir.");
    }

    const stocks = await tx.warehouseStock.findMany({
      where: { warehouseId: data.warehouseId, productId: { in: products.map((product) => product.id) } },
    });

    for (const item of data.items) {
      const stock = stocks.find((row) => row.productId === item.productId);

      assertOrderLineStock({
        quantity: item.quantity,
        availableQuantity: stock?.availableQuantity ?? 0,
        manualShortShipment: item.manualShortShipment,
        productName: products.find((product) => product.id === item.productId)?.name ?? "Ürün",
      });
    }

    const lines = data.items.map((item) => {
      const product = products.find((row) => row.id === item.productId);

      if (!product) {
        throw new Error("Ürün bulunamadı.");
      }

      const lineSubtotal = product.salePrice * item.quantity;
      const lineVat = (lineSubtotal * product.vatRate) / 100;

      return {
        productId: product.id,
        manualShortShipment: item.manualShortShipment,
        manualMissingQuantity: item.manualShortShipment ? item.manualMissingQuantity ?? null : null,
        productName: product.name,
        sku: product.sku,
        unit: product.unit,
        quantity: item.quantity,
        approvedQuantity: item.quantity,
        unitPrice: product.salePrice,
        vatRate: product.vatRate,
        lineSubtotal,
        lineVat,
        lineTotal: lineSubtotal + lineVat,
      };
    });
    const subtotal = lines.reduce((sum, item) => sum + item.lineSubtotal, 0);
    const vatTotal = lines.reduce((sum, item) => sum + item.lineVat, 0);

    return tx.franchiseOrder.create({
      data: {
        orderNumber: orderNumber(),
        franchiseeId,
        branchId: data.branchId || null,
        warehouseId: data.warehouseId,
        source: "MANUAL_OTHER",
        orderType: "FRANCHISE_SALE",
        invoiceStatus: data.invoicePreference === "NOT_REQUIRED" ? "NOT_REQUIRED" : "PENDING_MATCH",
        financialStatus:
          data.invoicePreference === "NOT_REQUIRED"
            ? ORDER_FINANCIAL_STATUSES.INVOICE_NOT_REQUIRED
            : ORDER_FINANCIAL_STATUSES.INVOICE_PENDING,
        subtotal,
        vatTotal,
        grandTotal: subtotal + vatTotal,
        currency,
        requestedDeliveryDate: data.requestedDeliveryDate ? new Date(data.requestedDeliveryDate) : null,
        notes: data.notes,
        createdBy: "Iceberry OS",
        items: { create: lines },
        activities: { create: { type: "ORDER_CREATED", description: "Sipariş incelemeye gönderildi.", createdBy: "Iceberry OS" } },
      },
    });
  });
}

export async function approveOrder(id: string) {
  return prisma.$transaction(tx => executeOrderApproval(tx, id), ORDER_APPROVAL_TRANSACTION_OPTIONS);
}

export async function createInvoice(id: string) {
  const order = await prisma.franchiseOrder.findUniqueOrThrow({ where: { id }, select: { orderType: true } });
  if (order.orderType === "EXTERNAL_SALE") {
    await createExternalSaleInvoice(id);
    return prisma.franchiseOrder.findUniqueOrThrow({ where: { id } });
  }
  await new ParasutInvoiceService().createSalesInvoiceForOrder(id);
  return prisma.franchiseOrder.findUniqueOrThrow({ where: { id } });
}

export async function changeOrderStatus(id: string, status: string) {
  if (status !== "WAREHOUSE_QUEUE") throw new Error("Geçersiz sipariş geçişi.");
  return prisma.$transaction(tx => executeOrderQueue(tx, id), ORDER_APPROVAL_TRANSACTION_OPTIONS);
}

export async function scanOrderBarcode(orderId: string, barcodeInput: string, userId?: string) {
  const barcode = barcodeInput.trim();
  if (!barcode) throw new Error("Barkod okutmalısınız.");

  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const order = await tx.franchiseOrder.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                barcode: true,
                unit: true,
                barcodes: {
                  where: { isActive: true },
                  select: { barcode: true, unitName: true, conversionFactor: true, barcodeType: true },
                },
              },
            },
          },
        },
      },
    });
    if (!order) throw new Error("Sipariş bulunamadı.");
    assertPickingEditable(order);
    if (["SHIPPED", "DELIVERED", "CANCELLED", "REJECTED"].includes(order.status)) {
      throw new Error("Kapalı sipariş için barkod okutulamaz.");
    }

    const item = order.items.find((row) => row.product.barcode === barcode || row.product.barcodes.some((itemBarcode) => itemBarcode.barcode === barcode));
    if (!item) {
      const [product, productBarcode] = await Promise.all([
        tx.product.findUnique({ where: { barcode }, select: { id: true } }),
        tx.productBarcode.findUnique({ where: { barcode }, select: { id: true } }),
      ]);
      if (productBarcode) throw new Error("Bu ürün siparişte bulunmuyor.");
      throw new Error(product ? "Bu ürün siparişte bulunmuyor." : "Bu barkod sistemde tanımlı değil.");
    }
    const matchedBarcode = item.product.barcodes.find((itemBarcode) => itemBarcode.barcode === barcode);
    const scannedQuantity = matchedBarcode?.conversionFactor ?? 1;
    const scannedUnit = matchedBarcode?.unitName ?? item.product.unit;

    if (!item.product.barcode && !matchedBarcode) throw new Error("Bu ürün için barkod tanımlanmamış.");
    const updatedPickedQuantity = nextPickedQuantity({
      currentPickedQuantity: item.pickedQuantity,
      orderedQuantity: item.quantity,
      scannedConversionFactor: scannedQuantity,
    });
    const nextMissingQuantity = Math.max(0, item.quantity - updatedPickedQuantity);

    await tx.franchiseOrderItem.update({
      where: { id: item.id },
      data: {
        pickedQuantity: updatedPickedQuantity,
        preparedQuantity: updatedPickedQuantity,
        missingQuantity: nextMissingQuantity,
      },
    });

    await tx.orderPickingScan.create({
      data: {
        orderId: order.id,
        orderItemId: item.id,
        productId: item.productId,
        barcode,
        quantity: scannedQuantity,
        scannedById: userId,
        scanType: "BARCODE_SCAN",
        note: `${item.productName} ${scannedUnit} barkoduyla hazırlandı. Ana stok karşılığı: ${scannedQuantity} ${item.unit}.`,
      },
    });

    await tx.franchiseOrder.update({
      where: { id: order.id },
      data: {
        status: "PREPARING",
        pickingStartedAt: order.pickingStartedAt ?? new Date(),
        readyToShipAt: null,
        packedAt: null,
        activities: {
          create: {
            type: "BARCODE_PICKED",
            description: `${item.productName} ${scannedUnit} barkodu okutuldu. Hazırlanan: ${updatedPickedQuantity}/${item.quantity}`,
            createdBy: userId,
          },
        },
      },
    });

    return { productName: item.productName, pickedQuantity: updatedPickedQuantity, orderedQuantity: item.quantity, scannedQuantity, scannedUnit };
  });
}

export async function overrideOrderPickingItem(input: {
  orderId: string;
  orderItemId: string;
  pickedQuantity: number;
  reason: string;
  note?: string;
  userId?: string;
}) {
  if (!manualReasonKeys.includes(input.reason)) throw new Error("Manuel işlem için geçerli bir neden seçmelisiniz.");
  if (!Number.isFinite(input.pickedQuantity) || input.pickedQuantity < 0) throw new Error("Hazırlanan miktar geçerli ve negatif olmayan bir sayı olmalıdır.");
  const note = input.note?.trim();
  if (!note) throw new Error("Manuel işlem notu zorunludur.");

  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, input.orderId);
    const item = await tx.franchiseOrderItem.findUnique({
      where: { id: input.orderItemId },
      include: { order: true, product: { select: { barcode: true } } },
    });
    if (!item || item.orderId !== input.orderId) throw new Error("Sipariş kalemi bulunamadı.");
    assertPickingEditable(item.order);
    if (["SHIPPED", "DELIVERED", "CANCELLED", "REJECTED"].includes(item.order.status)) {
      throw new Error("Kapalı sipariş kalemi değiştirilemez.");
    }
    if (input.pickedQuantity > item.quantity) throw new Error("Sipariş miktarı aşılamaz.");

    const nextMissingQuantity = Math.max(0, item.quantity - input.pickedQuantity);
    const delta = input.pickedQuantity - item.pickedQuantity;
    await tx.franchiseOrderItem.update({
      where: { id: item.id },
      data: {
        pickedQuantity: input.pickedQuantity,
        preparedQuantity: input.pickedQuantity,
        missingQuantity: nextMissingQuantity,
      },
    });
    await tx.orderPickingScan.create({
      data: {
        orderId: item.orderId,
        orderItemId: item.id,
        productId: item.productId,
        barcode: item.product.barcode,
        quantity: delta,
        scannedById: input.userId,
        scanType: "MANUAL_OVERRIDE",
        note: `${MANUAL_PICKING_REASONS[input.reason as keyof typeof MANUAL_PICKING_REASONS]}: ${note}`,
      },
    });
    return tx.franchiseOrder.update({
      where: { id: item.orderId },
      data: {
        status: "PREPARING",
        pickingStartedAt: item.order.pickingStartedAt ?? new Date(),
        readyToShipAt: null,
        packedAt: null,
        activities: {
          create: {
            type: "PICKING_MANUAL_OVERRIDE",
            description: `${item.productName} için manuel hazırlık miktarı ${input.pickedQuantity} olarak güncellendi.`,
            createdBy: input.userId,
          },
        },
      },
    });
  });
}

export async function confirmWarehouseControl(orderId: string, userId?: string) {
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const order = await tx.franchiseOrder.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: {
              select: {
                barcode: true,
                stocks: { select: { warehouseId: true, quantity: true, reservedQuantity: true } },
              },
            },
            pickingScans: true,
          },
        },
      },
    });
    if (!order) throw new Error("Sipariş bulunamadı.");
    assertPickingEditable(order);
    if (order.status === "READY" && order.readyToShipAt) return order;
    if (["SHIPPED", "DELIVERED", "CANCELLED", "REJECTED"].includes(order.status)) {
      throw new Error("Kapalı sipariş onaylanamaz.");
    }

    for (const item of order.items) {
      if (item.pickedQuantity > item.quantity) throw new Error(`${item.productName} için sipariş miktarı aşılamaz.`);
      const stock = item.product.stocks.find((row) => row.warehouseId === order.warehouseId);
      if ((stock?.quantity ?? 0) < item.pickedQuantity) throw new Error(`${item.productName} için fiziksel stok yetersiz.`);

      const barcodeScanTotal = item.pickingScans
        .filter((scan) => scan.scanType === "BARCODE_SCAN")
        .reduce((sum, scan) => sum + scan.quantity, 0);
      const hasManualOverride = item.pickingScans.some((scan) => scan.scanType === "MANUAL_OVERRIDE" && scan.note);

      if (item.product.barcode && item.pickedQuantity > barcodeScanTotal && !hasManualOverride) {
        throw new Error(`${item.productName} için barkod doğrulaması tamamlanmadı.`);
      }
      if (!item.product.barcode && item.pickedQuantity > 0 && !hasManualOverride) {
        throw new Error(`${item.productName} barkodsuz olduğu için manuel işlem gerekçesi zorunludur.`);
      }
    }

    for (const item of order.items) {
      const preparedQuantity = item.pickedQuantity;
      await tx.franchiseOrderItem.update({
        where: { id: item.id },
        data: {
          preparedQuantity,
          packedQuantity: preparedQuantity,
          missingQuantity: Math.max(0, item.quantity - preparedQuantity),
        },
      });
    }

    return tx.franchiseOrder.update({
      where: { id: order.id },
      data: {
        status: "READY",
        readyToShipAt: new Date(),
        packedAt: new Date(),
        activities: {
          create: {
            type: "WAREHOUSE_CONTROL_APPROVED",
            description: "Depo kontrolü onaylandı ve sipariş sevkiyata hazırlandı.",
            createdBy: userId,
          },
        },
      },
    });
  });
}

export async function releaseOrder(id: string, status: "REJECTED" | "CANCELLED") {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "FranchiseOrder" WHERE id = ${id} FOR UPDATE`;
    const order = await tx.franchiseOrder.findUnique({ where: { id }, include: { items: true } });

    if (!order) {
      throw new Error("Sipariş bulunamadı.");
    }
    if (["REJECTED", "CANCELLED", "SHIPPED", "DELIVERED"].includes(order.status)) return order;
    if (order.items.some((item) => item.shippedQuantity > 0)) throw new Error("Kısmi sevk edilen sipariş iptal yerine iade veya kalan ürün incelemesine alınmalıdır.");

    if (order.items.some((item) => item.reservedQuantity > 0)) {
      for (const item of [...order.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
        await releaseReservation(tx, {
          warehouseId: order.warehouseId,
          productId: item.productId,
          quantity: item.reservedQuantity,
          referenceType: "ORDER",
          referenceId: id,
          description: "Sipariş kapatıldığı için rezervasyon iade edildi.",
        });
        await tx.franchiseOrderItem.update({ where: { id: item.id }, data: { reservedQuantity: 0 } });
      }
    }

    return tx.franchiseOrder.update({
      where: { id },
      data: {
        status,
        [status === "REJECTED" ? "rejectedAt" : "cancelledAt"]: new Date(),
        activities: { create: { type: "STATUS_CHANGED", description: status === "REJECTED" ? "Sipariş reddedildi." : "Sipariş iptal edildi." } },
      },
    });
  });
}

export async function prepareOrder(id: string, items: { id: string; preparedQuantity: number; missingQuantity: number }[]) {
  return prisma.$transaction(tx => executeOrderPreparation(tx, id, items), ORDER_APPROVAL_TRANSACTION_OPTIONS);
}

export async function shipOrder(
  id: string,
  carrierName?: string,
  trackingNumber?: string,
  options?: { reason?: string; note?: string; expectedFulfillmentDate?: Date | null; createdById?: string },
) {
  return prisma.$transaction(async (tx) => {
    await lockShipmentSubstitutionOrders(tx, id);
    await tx.$queryRaw`SELECT id FROM "FranchiseOrder" WHERE id = ${id} FOR UPDATE`;
    const order = await tx.franchiseOrder.findUnique({ where: { id }, include: { items: true, shipment: true } });

    if (!order) {
      throw new Error("Sipariş bulunamadı.");
    }
    if (["SHIPPED", "DELIVERED"].includes(order.status)) return order;
    if (["CANCELLED", "REJECTED"].includes(order.status)) throw new Error("İptal edilen veya reddedilen sipariş sevk edilemez.");
    if (!order.readyToShipAt) {
      throw new Error("Depo kontrolü onaylanmadan sevkiyat yapılamaz.");
    }
    if (order.orderType !== "EXTERNAL_SALE" && !["CREATED", "NOT_REQUIRED"].includes(order.invoiceStatus)) {
      throw new Error("Depo onaylı fatura oluşmadan sevkiyat yapılamaz.");
    }

    let hasShipmentQuantity = false;
    for (const item of [...order.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
      if (item.preparedQuantity + item.missingQuantity < item.quantity) {
        throw new Error("Tüm kalemler kontrol edilmeden sevkiyat yapılamaz.");
      }
      if (item.preparedQuantity > item.quantity) {
        throw new Error("Sevk miktarı sipariş miktarını aşamaz.");
      }

      const shipQuantity = Math.max(0, item.preparedQuantity - item.shippedQuantity);
      if (shipQuantity <= 0) continue;
      hasShipmentQuantity = true;
      await shipReservedStock(tx, {
        warehouseId: order.warehouseId,
        productId: item.productId,
        quantity: shipQuantity,
        referenceType: "SHIPMENT",
        referenceId: id,
        netSalesAmount: isSalesOrder(order.orderType) ? item.lineSubtotal / item.quantity * shipQuantity : undefined,
        valuationCurrency: order.currency,
        description: `${order.orderNumber} sevkiyatı.`,
      });
      await tx.franchiseOrderItem.update({
        where: { id: item.id },
        data: {
          shippedQuantity: item.shippedQuantity + shipQuantity,
          reservedQuantity: Math.max(0, item.reservedQuantity - shipQuantity),
        },
      });
    }
    if (!hasShipmentQuantity) throw new Error("Sevk edilecek yeni ürün miktarı yok.");

    const shipment = await tx.shipment.upsert({
      where: { orderId: id },
      create: {
        orderId: id,
        warehouseId: order.warehouseId,
        shipmentNumber: `SVK-${order.orderNumber}`,
        status: "SHIPPED",
        carrierName,
        trackingNumber,
        shippedAt: new Date(),
      },
      update: { status: "SHIPPED", carrierName, trackingNumber, shippedAt: new Date() },
    });

    for (const item of order.items) {
      const totalShippedQuantity = item.preparedQuantity;
      const shipmentItem = await tx.shipmentItem.findFirst({
        where: { shipmentId: shipment.id, orderItemId: item.id },
        select: { id: true },
      });

      if (shipmentItem) {
        await tx.shipmentItem.update({
          where: { id: shipmentItem.id },
          data: { packedQuantity: totalShippedQuantity, shippedQuantity: totalShippedQuantity },
        });
      } else {
        await tx.shipmentItem.create({
          data: {
            shipmentId: shipment.id,
            orderItemId: item.id,
            productId: item.productId,
            packedQuantity: totalShippedQuantity,
            shippedQuantity: totalShippedQuantity,
          },
        });
      }

      await upsertShipmentBackorder(tx, {
        orderId: order.id,
        orderItemId: item.id,
        shipmentId: shipment.id,
        branchId: order.branchId,
        productId: item.productId,
        orderedQuantity: item.quantity,
        shippedQuantity: totalShippedQuantity,
        unit: item.unit,
        reason: options?.reason,
        note: options?.note,
        expectedFulfillmentDate: options?.expectedFulfillmentDate ?? null,
        createdById: options?.createdById,
      });
    }

    await settleShipmentSubstitutions(tx, id, options?.createdById);
    const hasBackorder = order.items.some((item) => item.preparedQuantity < item.quantity);
    return tx.franchiseOrder.update({
      where: { id },
      data: {
        status: hasBackorder ? "BACKORDER_PENDING" : "SHIPPED",
        shippedAt: new Date(),
        activities: {
          create: {
            type: hasBackorder ? "SHIPMENT_PARTIAL_WITH_BACKORDER" : "SHIPMENT_DISPATCHED",
            description: hasBackorder ? "Sipariş kısmi sevk edildi; eksik ürünler borçlu ürün olarak açıldı." : "Sipariş sevk edildi ve stoktan düşüldü.",
          },
        },
      },
    });
  }, ORDER_APPROVAL_TRANSACTION_OPTIONS);
}
