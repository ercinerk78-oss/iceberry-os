import type { CreateSalesInvoiceInput, ParasutInvoicePayload } from "@/lib/integrations/parasut/types";
import { z } from "zod";

export class ParasutClient {
  constructor(private readonly fetcher: typeof fetch = fetch) {}
  private readonly baseUrl = process.env.PARASUT_API_URL ?? "https://api.parasut.com/v4";
  private readonly companyId = process.env.PARASUT_COMPANY_ID ?? "";
  private readonly accessToken = process.env.PARASUT_ACCESS_TOKEN ?? "";

  isConfigured() {
    return Boolean(this.companyId && this.accessToken);
  }

  async testConnection() {
    if (!this.isConfigured()) throw new Error("Paraşüt API token veya company id eksik.");
    const response = await fetch(`${this.baseUrl}/${this.companyId}/me`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Paraşüt bağlantı testi başarısız: ${response.status}`);
    return true;
  }

  async createSalesInvoice(input: CreateSalesInvoiceInput) {
    if (!this.isConfigured()) throw new Error("Paraşüt API token veya company id eksik.");
    const response = await this.fetcher(`${this.baseUrl}/${this.companyId}/sales_invoices`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.accessToken}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(salesInvoicePayload(input)),
    });
    if (!response.ok) throw new Error(`Paraşüt satış faturası oluşturulamadı: ${response.status}`);
    const result = z.object({ data: z.object({ id: z.string().min(1), attributes: z.object({ invoice_no: z.string().nullable().optional(), net_total: z.coerce.number().optional(), currency: z.string().optional() }).passthrough() }) }).parse(await response.json());
    return { id: result.data.id, number: result.data.attributes.invoice_no ?? undefined, status: "CREATED", total: result.data.attributes.net_total, currency: result.data.attributes.currency === "TRL" ? "TRY" : result.data.attributes.currency };
  }

  async getInvoice(invoiceId: string) {
    if (!this.isConfigured()) throw new Error("Paraşüt API token veya company id eksik.");
    const response = await fetch(`${this.baseUrl}/${this.companyId}/invoices/${encodeURIComponent(invoiceId)}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Paraşüt faturası alınamadı: ${response.status}`);
    return response.json() as Promise<ParasutInvoicePayload>;
  }

  async getSalesContact(contactId: string) {
    if (!this.isConfigured() || !/^\d{1,30}$/.test(contactId)) throw new Error("Paraşüt müşteri bağlantısı doğrulanamadı.");
    const response = await this.fetcher(`${this.baseUrl}/${this.companyId}/contacts/${contactId}`, { headers: { Authorization: `Bearer ${this.accessToken}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error("Paraşüt müşteri kaydı okunamadı.");
    return z.object({ data: z.object({ id: z.string(), attributes: z.object({ name: z.string(), tax_number: z.string().nullable().optional() }) }) }).parse(await response.json()).data;
  }

  async getSalesInvoiceDetails(invoiceId: string) {
    if (!this.isConfigured() || !/^\d{1,30}$/.test(invoiceId)) throw new Error("Paraşüt fatura bağlantısı doğrulanamadı.");
    const response = await this.fetcher(`${this.baseUrl}/${this.companyId}/sales_invoices/${invoiceId}?include=details,details.product,contact`, { headers: { Authorization: `Bearer ${this.accessToken}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error("Paraşüt faturası okunamadı.");
    return parseSalesInvoiceDetails(await response.json());
  }
}

export function parseSalesInvoiceDetails(raw: unknown) {
  const link = z.object({ data: z.object({ id: z.string(), type: z.string() }) });
  const parsed = z.object({ data: z.object({ id: z.string(), attributes: z.object({ item_type: z.string(), invoice_no: z.string().nullable().optional(), net_total: z.coerce.number().finite(), currency: z.string(), discount_value: z.coerce.number().default(0) }), relationships: z.object({ contact: link, details: z.object({ data: z.array(z.object({ id: z.string() })) }) }) }), included: z.array(z.object({ id: z.string(), type: z.string(), attributes: z.record(z.string(), z.unknown()), relationships: z.object({ product: link.optional() }).passthrough().optional() })).default([]) }).parse(raw);
  const d = parsed.data;
  if (d.attributes.item_type !== "invoice" || d.attributes.discount_value !== 0) throw new Error("Fatura türü veya iskonto doğrulanamadı.");
  const lines = d.relationships.details.data.map(ref => {
    const matches = parsed.included.filter(row => row.type === "sales_invoice_details" && row.id === ref.id);
    if (matches.length !== 1) throw new Error("Fatura kalemleri eksik veya mükerrer.");
    const detail = matches[0];
    const a = z.object({ quantity: z.coerce.number().finite().positive(), unit_price: z.coerce.number().finite().nonnegative(), vat_rate: z.coerce.number().finite().min(0).max(100), discount_value: z.coerce.number().default(0) }).parse(detail.attributes);
    if (a.discount_value !== 0 || !detail.relationships?.product?.data.id) throw new Error("Fatura ürünü veya iskonto doğrulanamadı.");
    return { externalProductId: detail.relationships.product.data.id, quantity: a.quantity, unitPrice: a.unit_price, vatRate: a.vat_rate };
  });
  return { id: d.id, number: d.attributes.invoice_no, contactId: d.relationships.contact.data.id, currency: d.attributes.currency === "TRL" ? "TRY" : d.attributes.currency, total: d.attributes.net_total, lines };
}

function salesInvoicePayload(input: CreateSalesInvoiceInput) {
  if (input.externalReferenceKey) z.uuid().parse(input.externalReferenceKey);
  return { data: {
    type: "sales_invoices",
    attributes: { item_type: "invoice", description: `Iceberry OS ${input.orderNumber}`, issue_date: new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Istanbul" }), currency: input.currency === "TRY" ? "TRL" : input.currency },
    relationships: {
      contact: { data: { id: input.contactExternalId, type: "contacts" } },
      ...(input.externalReferenceKey ? { external_reference_key: { data: { type: "external_reference_keys", attributes: { key: input.externalReferenceKey } } } } : {}),
      details: { data: input.lines.map(line => ({ type: "sales_invoice_details", attributes: { quantity: line.quantity, unit_price: line.unitPrice, vat_rate: line.vatRate, description: `${line.name} (${line.sku ?? ""})` }, ...(line.externalProductId ? { relationships: { product: { data: { id: line.externalProductId, type: "products" } } } } : {}) })) },
    },
  } };
}
