import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import { ExternalSalesError, externalInvoiceSummary } from "./external-sales";
import { ParasutClient } from "./integrations/parasut/client";
import { normalizeBranchSearch } from "./branch-search";

const batchSchema = z.object({ referenceKey: z.uuid(), contactId: z.string(), currency: z.string(), total: z.number().finite(), lines: z.array(z.object({ itemId: z.string(), productId: z.string(), externalProductId: z.string(), name: z.string(), sku: z.string(), unit: z.string(), quantity: z.number().positive(), unitPrice: z.number().nonnegative(), vatRate: z.number().min(0).max(100) })).min(1) });
type Batch = z.infer<typeof batchSchema>;
type Invoice = Awaited<ReturnType<ParasutClient["getSalesInvoiceDetails"]>>;

export function assertExternalInvoiceMatches(batch: Batch, invoice: Invoice) {
  if (batch.contactId !== invoice.contactId || batch.currency !== invoice.currency || Math.abs(batch.total - invoice.total) > 0.011 || batch.lines.length !== invoice.lines.length) throw new ExternalSalesError("Faturanın müşterisi, para birimi veya tutarı satışla eşleşmiyor.");
  for (const line of batch.lines) {
    const matches = invoice.lines.filter(other => other.externalProductId === line.externalProductId);
    if (matches.length !== 1 || Math.abs(matches[0].quantity - line.quantity) > 1e-8 || Math.abs(matches[0].unitPrice - line.unitPrice) > 1e-8 || Math.abs(matches[0].vatRate - line.vatRate) > 1e-8) throw new ExternalSalesError("Fatura ürünleri, sevk miktarları, fiyat veya KDV eşleşmiyor.");
  }
}

export class ExternalSalesBilling {
  constructor(private readonly db = prisma, private readonly client = new ParasutClient()) {}
  async run(orderId: string, actorId: string, existingInvoiceId?: string) {
    if (!this.client.isConfigured()) throw new ExternalSalesError("Paraşüt bağlantısı yapılandırılmamış. Fatura oluşturulmadı.");
    const initial = await this.db.franchiseOrder.findUnique({ where: { id: orderId } });
    if (!initial || initial.orderType !== "EXTERNAL_SALE" || initial.branchId || initial.franchiseeId) throw new ExternalSalesError("Harici satış bulunamadı.");
    const key = `PARASUT:EXTERNAL_SALE_INVOICE:${orderId}`;
    const event = await this.db.integrationEvent.upsert({ where: { idempotencyKey: key }, create: { provider: "PARASUT", eventType: "EXTERNAL_SALE_INVOICE", direction: "OUTBOUND", externalEntityId: orderId, internalEntityType: "FranchiseOrder", internalEntityId: orderId, idempotencyKey: key }, update: {} });
    const uncertain = event.status === "MANUAL_REVIEW" || event.status === "PROCESSING";
    const claim = await this.db.integrationEvent.updateMany({ where: { id: event.id, OR: [ { status: { in: existingInvoiceId ? ["RECEIVED", "SUCCESS", "MANUAL_REVIEW"] : ["RECEIVED", "SUCCESS"] } }, ...(existingInvoiceId ? [{ status: "PROCESSING", updatedAt: { lte: new Date(Date.now() - 5 * 60_000) } }] : []) ] }, data: { status: "PROCESSING", attemptCount: { increment: 1 } } });
    if (!claim.count) throw new ExternalSalesError("Fatura işlemi sürüyor veya önceki sonuç belirsiz. Yeni fatura gönderilmedi; mevcut faturayı doğrulayarak eşleştirin.");
    let sent = false;
    try {
      const order = await this.db.franchiseOrder.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, salesCustomer: true } });
      if (order.orderType !== "EXTERNAL_SALE" || ["DRAFT", "DRAFT_CANCELLED", "REJECTED", "CANCELLED"].includes(order.status)) throw new ExternalSalesError("Bu satış için fatura oluşturulamaz.");
      if (existingInvoiceId) {
        const saved = await this.db.externalInvoice.findUnique({ where: { provider_externalInvoiceId: { provider: "PARASUT", externalInvoiceId: existingInvoiceId } } });
        if (saved?.orderId === orderId) {
          if (uncertain) throw new ExternalSalesError("Bu fatura daha önce işlendi. Belirsiz kalan yeni fatura denemesini eşleştirin; önceki fatura bu kilidi açamaz.");
          await this.db.integrationEvent.update({ where: { id: event.id }, data: { status: "SUCCESS" } }); return;
        }
        if (saved?.orderId || await this.db.franchiseOrder.findFirst({ where: { id: { not: orderId }, parasutInvoiceId: existingInvoiceId }, select: { id: true } })) throw new ExternalSalesError("Bu fatura başka bir siparişe bağlı.");
      }
      const summary = externalInvoiceSummary(order.items);
      if (!summary.lines.length) throw new ExternalSalesError("Faturalanacak yeni fiili sevkiyat bulunamadı.");
      const snapshot = order.salesCustomerSnapshot as { parasutContactId?: string | null; taxNumber?: string | null; name?: string } | null;
      const contactId = snapshot?.parasutContactId || order.salesCustomer?.parasutContactId;
      if (!contactId) throw new ExternalSalesError("Müşteri kartına Paraşüt müşteri kimliğini kaydedin.");
      const contact = await this.client.getSalesContact(contactId);
      if (contact.id !== contactId || (snapshot?.taxNumber ? contact.attributes.tax_number !== snapshot.taxNumber : normalizeBranchSearch(contact.attributes.name) !== normalizeBranchSearch(snapshot?.name ?? order.customerName ?? ""))) throw new ExternalSalesError("Paraşüt müşteri bilgileri satış müşterisiyle eşleşmiyor.");
      let batch: Batch;
      if (existingInvoiceId && uncertain && event.requestPayload) {
        const saved = batchSchema.safeParse(JSON.parse(event.requestPayload));
        if (!saved.success) throw new ExternalSalesError("Önceki fatura denemesi muhasebe tarafından incelenmelidir.");
        batch = saved.data;
        if (batch.contactId !== contactId || batch.currency !== order.currency) throw new ExternalSalesError("Önceki fatura müşterisi veya para birimi değişmiş; muhasebe kontrolü gerekiyor.");
      } else {
        const mappings = await this.db.externalProductMapping.findMany({ where: { sourceSystem: "PARASUT", isActive: true, productId: { in: summary.lines.map(line => line.item.productId) } } });
        batch = { referenceKey: randomUUID(), contactId, currency: order.currency, total: summary.grandTotal, lines: summary.lines.map(({ item, quantity }) => {
          const found = mappings.filter(m => m.productId === item.productId);
          if (found.length !== 1 || found[0].conversionFactor !== 1) throw new ExternalSalesError("Ürünlerin Paraşüt eşleştirmeleri tekil ve OS ana birimiyle aynı olmalıdır.");
          return { itemId: item.id, productId: item.productId, externalProductId: found[0].externalProductId, name: item.productName, sku: item.sku, unit: item.unit, quantity, unitPrice: item.unitPrice, vatRate: item.vatRate };
        }) };
      }
      if (new Set(batch.lines.map(line => line.externalProductId)).size !== batch.lines.length) throw new ExternalSalesError("Birden fazla ürün aynı Paraşüt kartına bağlanmış.");
      let invoice: { id: string; number?: string | null; total?: number; currency?: string };
      if (existingInvoiceId) {
        const detail = await this.client.getSalesInvoiceDetails(existingInvoiceId);
        assertExternalInvoiceMatches(batch, detail);
        invoice = detail;
      } else {
        await this.db.integrationEvent.update({ where: { id: event.id }, data: { requestPayload: JSON.stringify(batch) } });
        sent = true;
        invoice = await this.client.createSalesInvoice({ externalReferenceKey: batch.referenceKey, orderId, orderNumber: order.orderNumber, contactExternalId: contactId, total: batch.total, currency: batch.currency, lines: batch.lines });
        if (!/^\d{1,30}$/.test(invoice.id) || (invoice.currency && invoice.currency !== batch.currency) || (invoice.total !== undefined && Math.abs(invoice.total - batch.total) > 0.011)) throw new ExternalSalesError("Paraşüt yanıtı doğrulanamadı. Yeni fatura göndermeyin; mevcut faturayı eşleştirin.");
      }
      await this.db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM "FranchiseOrder" WHERE id = ${orderId} FOR UPDATE`;
        const current = await tx.franchiseOrder.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
        for (const line of batch.lines) {
          const actual = current.items.find(item => item.id === line.itemId);
          if (!actual || actual.shippedQuantity - actual.invoicedQuantity + 1e-8 < line.quantity) throw new ExternalSalesError("Sevkiyat / fatura miktarı değişti. Muhasebe kontrolü gerekiyor.");
          await tx.franchiseOrderItem.update({ where: { id: line.itemId }, data: { invoicedQuantity: { increment: line.quantity } } });
        }
        const invoiceData = { provider: "PARASUT", invoiceType: "SALES", externalInvoiceId: invoice.id, invoiceNumber: invoice.number, orderId, customerName: order.customerName, status: "MATCHED", total: new Prisma.Decimal(batch.total), currency: batch.currency, matchedAt: new Date(), payload: JSON.stringify({ referenceKey: batch.referenceKey, lines: batch.lines }) };
        const existing = await tx.externalInvoice.findUnique({ where: { provider_externalInvoiceId: { provider: "PARASUT", externalInvoiceId: invoice.id } } });
        if (existing) {
          const claimed = await tx.externalInvoice.updateMany({ where: { id: existing.id, orderId: null }, data: invoiceData });
          if (!claimed.count) throw new ExternalSalesError("Bu fatura başka bir siparişe bağlanmış. Muhasebe kontrolü gerekiyor.");
        } else await tx.externalInvoice.create({ data: invoiceData });
        await tx.franchiseOrder.update({ where: { id: orderId }, data: { parasutInvoiceId: invoice.id, parasutInvoiceNumber: invoice.number, invoiceStatus: "CREATED", financialStatus: "INVOICE_MATCHED", invoicedAt: new Date(), invoiceTotal: new Prisma.Decimal(current.invoiceTotal ?? 0).plus(batch.total), invoiceCurrency: batch.currency, activities: { create: { type: "EXTERNAL_SALE_INVOICE_MATCHED", description: "Fiili sevkiyat Paraşüt satış faturasıyla eşleştirildi.", createdBy: actorId } } } });
        await tx.integrationEvent.update({ where: { id: event.id }, data: { status: "SUCCESS", processedAt: new Date(), responsePayload: JSON.stringify({ invoiceId: invoice.id }), errorMessage: null, errorCode: null } });
      });
    } catch (error) {
      await this.db.integrationEvent.update({ where: { id: event.id }, data: { status: sent || uncertain ? "MANUAL_REVIEW" : "SUCCESS", errorCode: "EXTERNAL_INVOICE_CHECK_REQUIRED", errorMessage: "Sonuç doğrulanmadan yeni fatura gönderilmez." } });
      if (error instanceof ExternalSalesError) throw error;
      throw new ExternalSalesError(sent || uncertain ? "Fatura sonucu belirsiz. Tekrar gönderilmedi; Paraşüt'teki faturayı doğrulayarak eşleştirin." : "Paraşüt doğrulaması tamamlanamadı. Bağlantı ve eşleştirmeleri kontrol edin.");
    }
  }
}

export async function createExternalSaleInvoice(orderId: string, actorId = "Iceberry OS") { return new ExternalSalesBilling().run(orderId, actorId); }
export async function matchExternalSaleInvoice(orderId: string, invoiceId: string, actorId: string) { return new ExternalSalesBilling().run(orderId, actorId, invoiceId); }
