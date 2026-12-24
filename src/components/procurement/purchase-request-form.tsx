"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search, Trash2, TriangleAlert } from "lucide-react";

import { createPurchaseRequestAction, getRecentPurchaseRequests, type ProcurementActionState } from "@/app/procurement/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { purchaseRequestStock } from "@/lib/purchase-request-stock";
import type { RecentPurchaseRequest } from "@/lib/recent-purchase-requests";
import { procurementLabel, PURCHASE_ORDER_STATUSES, PURCHASE_REQUEST_STATUSES } from "@/lib/procurement";

type Option = { id: string; name: string };
type ProductOption = { id: string; name: string; sku: string; unit: string; purchasePrice: number; vatRate: number; stocks: { warehouseId: string; quantity: number }[]; supplierProducts: { unitPrice: number | null; lastQuotedAt: string | null; isPreferred: boolean }[] };
type Line = { key: string; productId: string; productSearch: string; quantity: string; estimatedUnitCost: string; vatRate: string; notes: string };

const initialState: ProcurementActionState = { ok: false, message: "" };
export type PurchaseRequestDraft = {
  id: string; updatedAt: string; title: string; warehouseId: string; supplierId: string;
  priority: string; orderDate: string; neededByDate: string; termDate: string; notes: string;
  items: { productId: string; quantity: number; estimatedUnitCost: number | null; notes: string }[];
};

export function PurchaseRequestForm({
  warehouses,
  suppliers,
  products,
  title = "Depodan Satın Alma Talebi Oluştur",
  draft,
}: {
  warehouses: Option[];
  suppliers: Option[];
  products: ProductOption[];
  title?: string;
  draft?: PurchaseRequestDraft;
}) {
  const [state, action, pending] = useActionState(createPurchaseRequestAction, initialState);
  const [lines, setLines] = useState<Line[]>(() => draft ? draft.items.map(item => {
    const product = products.find(product => product.id === item.productId);
    return { key: crypto.randomUUID(), productId: item.productId, productSearch: product ? productLabel(product) : item.productId, quantity: String(item.quantity).replace(".", ","), estimatedUnitCost: item.estimatedUnitCost == null ? "" : String(item.estimatedUnitCost).replace(".", ","), vatRate: String(product?.vatRate ?? 20), notes: item.notes };
  }) : [emptyLine()]);
  const [warehouseId, setWarehouseId] = useState(draft?.warehouseId ?? "");
  const [fields, setFields] = useState({ title: draft?.title ?? "", supplierId: draft?.supplierId ?? "", priority: draft?.priority ?? "NORMAL", orderDate: draft?.orderDate ?? "", neededByDate: draft?.neededByDate ?? "", termDate: draft?.termDate ?? "", notes: draft?.notes ?? "" });
  const [recent, setRecent] = useState<{ selection: string; items: RecentPurchaseRequest[]; failed: boolean }>({ selection: "", items: [], failed: false });
  const selection = JSON.stringify([...new Set(lines.map(line => line.productId).filter(Boolean))].sort());
  const requestId = state.requestId ?? draft?.id;
  useEffect(() => {
    let cancelled = false;
    getRecentPurchaseRequests(JSON.parse(selection), requestId).then(items => {
      if (!cancelled) setRecent({ selection, items, failed: false });
    }).catch(() => {
      if (!cancelled) setRecent({ selection, items: [], failed: true });
    });
    return () => { cancelled = true; };
  }, [selection, state, requestId]);

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((current) => current.map((line) => {
      if (line.key !== key) return line;
      const next = { ...line, ...patch };
      if (patch.productId) {
        const product = products.find((item) => item.id === patch.productId);
        if (product) {
          next.productSearch = productLabel(product);
          next.estimatedUnitCost = formatInputNumber(lastKnownPrice(product));
          next.vatRate = String(product.vatRate);
        }
      }
      return next;
    }));
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="requestId" value={state.requestId ?? draft?.id ?? ""} />
      <input type="hidden" name="updatedAt" value={state.updatedAt ?? draft?.updatedAt ?? ""} />
      <fieldset disabled={pending || state.submitted} className="min-w-0 space-y-4">
      <Card className="shadow-none">
        <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            Talep Başlığı
            <input name="title" required value={fields.title} onChange={event => setFields({ ...fields, title: event.target.value })} placeholder="Örn. Merkez depo içecek stoğu" className="mt-1 h-10 w-full rounded-lg border px-3" />
          </label>
          <label className="text-sm">
            Talep Deposu
            <select name="warehouseId" required value={warehouseId} onChange={event => setWarehouseId(event.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3">
              <option value="">Depo seçin</option>
              {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
            </select>
          </label>
          <label className="text-sm">
            Önerilen Tedarikçi
            <select name="supplierId" value={fields.supplierId} onChange={event => setFields({ ...fields, supplierId: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-3">
              <option value="">Satın alma ekibi seçsin</option>
              <option value="__UNSPECIFIED__">DİĞER / BELİRSİZ</option>
              {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </label>
          <label className="text-sm">
            Öncelik
            <select name="priority" value={fields.priority} onChange={event => setFields({ ...fields, priority: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-3">
              <option value="LOW">Düşük</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">Yüksek</option>
              <option value="URGENT">Acil</option>
            </select>
          </label>
          <label className="text-sm">
            Sipariş Tarihi
            <input name="orderDate" type="date" value={fields.orderDate} onChange={event => setFields({ ...fields, orderDate: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-3" />
          </label>
          <label className="text-sm">
            İhtiyaç Tarihi
            <input name="neededByDate" type="date" value={fields.neededByDate} onChange={event => setFields({ ...fields, neededByDate: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-3" />
          </label>
          <label className="text-sm">
            Termin Tarihi
            <input name="termDate" type="date" value={fields.termDate} onChange={event => setFields({ ...fields, termDate: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-3" />
          </label>
          <label className="text-sm md:col-span-2">
            Talep Notu
            <textarea name="notes" value={fields.notes} onChange={event => setFields({ ...fields, notes: event.target.value })} placeholder="Depo ihtiyacını açıklayın" className="mt-1 min-h-20 w-full rounded-lg border p-3" />
          </label>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Talep Kalemleri</CardTitle>
          <Button type="button" variant="outline" onClick={() => setLines((current) => [emptyLine(), ...current])}>
            <Plus className="size-4" /> Kalem Ekle
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.map((line) => {
            const product = products.find((item) => item.id === line.productId);
            const matches = productMatches(products, line.productSearch);
            const previousRequests = recent.selection === selection ? recent.items.filter(item => item.productId === line.productId) : [];

            return (
              <div key={line.key} className="grid gap-3 rounded-lg border p-3 lg:grid-cols-[1.5fr_0.45fr_0.55fr_0.45fr_0.8fr_0.9fr_auto]">
                <div className="relative min-w-0 text-sm">
                  <label htmlFor={`purchase-product-${line.key}`} className="block text-base font-bold text-gray-950">Ürün Adı / SKU ile Ara</label>
                  <div className="relative mt-2">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-gray-700" />
                  <input
                    id={`purchase-product-${line.key}`}
                    value={line.productSearch}
                    onChange={(event) => updateLine(line.key, { productSearch: event.target.value, productId: "" })}
                    placeholder="Ürün adı veya SKU ara"
                    className="h-12 w-full min-w-0 rounded-md border-2 border-gray-600 bg-white pl-11 pr-3 text-base font-semibold text-gray-950 shadow-sm placeholder:font-medium placeholder:text-gray-600 focus-visible:border-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30"
                  />
                  </div>
                  <input type="hidden" name="productId" value={line.productId} />
                  {line.productSearch && !line.productId ? (
                    <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border bg-white p-1 shadow-lg">
                      {matches.slice(0, 12).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updateLine(line.key, { productId: item.id })}
                          className="block min-h-12 w-full rounded-md px-3 py-3 text-left text-base text-gray-950 hover:bg-[#f8faf6] focus-visible:outline-2 focus-visible:outline-emerald-700"
                        >
                          <span className="break-words font-semibold">{item.name}</span>
                          <span className="block text-sm text-gray-700">{item.sku} · {item.unit}</span>
                        </button>
                      ))}
                      {!matches.length ? <p className="px-3 py-2 text-[#65705f]">Ürün bulunamadı.</p> : null}
                    </div>
                  ) : null}
                </div>
                <label className="text-xs">
                  Miktar
                  <input name="quantity" type="text" inputMode="decimal" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-2" />
                </label>
                <label className="text-xs">
                  Tahmini Fiyat
                  <input name="estimatedUnitCost" type="text" inputMode="decimal" placeholder="0,70" value={line.estimatedUnitCost} onChange={(event) => updateLine(line.key, { estimatedUnitCost: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-2" />
                </label>
                <label className="text-xs">
                  KDV
                  <input name="vatRate" readOnly value={line.productId ? line.vatRate : ""} className="mt-1 h-10 w-full rounded-lg border bg-muted px-2" />
                </label>
                <label className="min-w-0 text-xs">
                  Depodaki Mevcut Stok
                  <input readOnly value={purchaseRequestStock(product, warehouseId)} placeholder={!warehouseId ? "Önce depo seçin" : !product ? "Önce ürün seçin" : ""} className="mt-1 h-10 w-full min-w-0 rounded-lg border bg-muted px-2" />
                </label>
                <label className="text-xs">
                  Not
                  <input name="itemNotes" value={line.notes} onChange={(event) => updateLine(line.key, { notes: event.target.value })} className="mt-1 h-10 w-full rounded-lg border px-2" />
                </label>
                <div className="flex items-end justify-between gap-2">
                  <p className="pb-2 text-xs text-[#65705f]">{product?.unit ?? "Birim"}</p>
                  <Button type="button" variant="outline" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                {previousRequests.length > 0 ? <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 lg:col-span-full">
                  <p className="flex items-start gap-2 font-semibold"><TriangleAlert className="mt-0.5 size-4 shrink-0" />Bu ürün için son 10 gün içinde {previousRequests.length} talep veya sipariş kaydı var.</p>
                  <ul className="mt-2 max-h-52 space-y-2 overflow-y-auto">{previousRequests.map((item, index) => <li key={`${item.kind}-${item.id}-${index}`}>{item.href ? <Link target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2" href={item.href}>{item.requestNumber}</Link> : <span className="font-semibold">{item.requestNumber}</span>} · {new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))} · {item.warehouseName} · {item.quantity.toLocaleString("tr-TR", { maximumFractionDigits: 9 })} {item.unit} · {procurementLabel(item.kind === "ORDER" ? PURCHASE_ORDER_STATUSES : PURCHASE_REQUEST_STATUSES, item.status)}</li>)}</ul>
                  <p className="mt-2">Bilgilendirme amaçlıdır. Yeni talep oluşturmaya devam edebilirsiniz.</p>
                </div> : null}
              </div>
            );
          })}
          {recent.selection === selection && recent.failed ? <p role="status" className="text-sm text-amber-800">Son 10 günlük talep ve sipariş geçmişi kontrol edilemedi. Bu durum yeni talep oluşturmanıza engel değildir.</p> : null}
          {state.message ? (
            <p className={`rounded-lg p-3 text-sm ${state.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
              {state.message}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button name="intent" value="save" disabled={pending || state.submitted}>{pending ? "Kaydediliyor..." : "Taslağı Kaydet"}</Button>
            {state.requestId || draft ? <Button name="intent" value="submit" variant="outline" disabled={pending || state.submitted}>Kaydet ve Onaya Gönder</Button> : null}
          </div>
        </CardContent>
      </Card>
      </fieldset>
      {state.submitted ? <Button asChild variant="outline"><Link href="/warehouse/purchase-requests">Son Taleplere Dön</Link></Button> : null}
    </form>
  );
}

function emptyLine(): Line {
  return { key: crypto.randomUUID(), productId: "", productSearch: "", quantity: "", estimatedUnitCost: "", vatRate: "20", notes: "" };
}

function productLabel(product: ProductOption) {
  return `${product.name} - ${product.sku}`;
}

function productMatches(products: ProductOption[], query: string) {
  const text = query.trim().toLocaleLowerCase("tr-TR");
  if (!text) return products.slice(0, 12);
  return products.filter((product) => `${product.name} ${product.sku}`.toLocaleLowerCase("tr-TR").includes(text));
}

function formatInputNumber(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "";
  return String(value).replace(".", ",");
}

function lastKnownPrice(product: ProductOption) {
  const supplierPrice = product.supplierProducts.find((mapping) => mapping.unitPrice != null)?.unitPrice;
  return supplierPrice ?? product.purchasePrice;
}
