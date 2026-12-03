"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Save, Send, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveExternalDraft } from "@/app/orders/external/actions";
import { money } from "@/lib/warehouse";
import { normalizeBranchSearch } from "@/lib/branch-search";

type Product = { id: string; name: string; sku: string; unit: string; salePrice: number; vatRate: number; currency: string; available: Record<string, number> };
type Line = { productId: string; quantity: number; unitPrice: number; manualShortShipment: boolean; manualMissingQuantity?: number };
export type ExternalEditorInitial = { id: string; version: number; customerId: string; warehouseId: string; notes: string; requestedDeliveryDate: string; items: Line[]; saved: boolean };
export function ExternalSaleEditor({ customers, products, warehouses, initial }: {
  customers: { id: string; name: string; phone: string | null }[];
  products: Product[]; warehouses: { id: string; name: string }[]; initial: ExternalEditorInitial;
}) {
  const router = useRouter();
  const [record, setRecord] = useState(initial);
  const [query, setQuery] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState("");
  const change = (next: Partial<ExternalEditorInitial>) => { setRecord(value => ({ ...value, ...next })); setDirty(true); setMessage(""); };
  const lineChange = (index: number, patch: Partial<Line>) => change({ items: record.items.map((line, i) => i === index ? { ...line, ...patch } : line) });
  const filtered = query.trim() ? products.filter(p => normalizeBranchSearch(`${p.name} ${p.sku}`).includes(normalizeBranchSearch(query))).slice(0, 15) : [];
  const customer = customers.find(c => c.id === record.customerId);
  const currency = products.find(p => p.id === record.items[0]?.productId)?.currency ?? "TRY";
  const totals = record.items.reduce((sum, line) => {
    const product = products.find(p => p.id === line.productId);
    return sum + line.quantity * line.unitPrice * (1 + (product?.vatRate ?? 0) / 100);
  }, 0);
  async function save(command: "save" | "submit" | "cancel") {
    if (busy) return;
    if (command === "submit" && (dirty || !record.saved)) { setMessage("Önce değişiklikleri taslağa kaydedin."); return; }
    setBusy(true); setMessage("");
    try {
      const result = await saveExternalDraft({ id: record.id, version: record.version, command, orderType: "EXTERNAL_SALE", salesCustomerId: record.customerId, warehouseId: record.warehouseId, invoicePreference: "CREATE_LATER", notes: record.notes, requestedDeliveryDate: record.requestedDeliveryDate || undefined, items: record.items });
      setMessage(result.message);
      if (result.ok) {
        setRecord(value => ({ ...value, version: result.record.version, saved: true })); setDirty(false);
        if (command !== "save") router.push(`/orders/external/${record.id}`);
        else if (!record.saved) router.replace(`/orders/external?draft=${record.id}`);
        router.refresh();
      }
    } catch { setMessage("İşlem tamamlanamadı. Yeniden deneyin; kaydetmeden sayfadan ayrılmayın."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <div className="grid gap-4 md:grid-cols-3">
      <div className="relative grid gap-1"><label htmlFor="external-customer" className="text-sm font-semibold">Müşteri</label><input id="external-customer" value={customerQuery || customer?.name || ""} onChange={e => { setCustomerQuery(e.target.value); change({ customerId: "" }); }} placeholder="Müşteri adı veya telefon ara" autoComplete="off" className="h-11 rounded-md border bg-white px-3" />{customerQuery && <ul className="absolute top-full z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-white shadow-lg">{customers.filter(c => normalizeBranchSearch(`${c.name} ${c.phone ?? ""}`).includes(normalizeBranchSearch(customerQuery))).slice(0, 20).map(c => <li key={c.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-emerald-50" onClick={() => { change({ customerId: c.id }); setCustomerQuery(""); }}>{c.name}</button></li>)}</ul>}</div>
      <label className="grid gap-1 text-sm font-semibold">Depo<select disabled={record.saved} value={record.warehouseId} onChange={e => change({ warehouseId: e.target.value })} className="h-11 rounded-md border bg-white px-3">{warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-semibold">Talep edilen teslim tarihi<input type="date" value={record.requestedDeliveryDate} onChange={e => change({ requestedDeliveryDate: e.target.value })} className="h-11 rounded-md border bg-white px-3" /></label>
    </div>
    <section className="space-y-3 border-y py-4">
      <label className="grid gap-2 text-base font-bold">Ürün adı veya SKU ile ara<input value={query} onChange={e => setQuery(e.target.value)} className="h-12 rounded-md border-2 border-[#527749] bg-white px-3 text-base font-semibold text-black" /></label>
      {selected && <p role="status" className="text-sm font-semibold text-emerald-700">{selected} sepete eklendi.</p>}
      {query && <div className="max-h-64 overflow-y-auto divide-y border">{filtered.map(p => <button key={p.id} type="button" className="flex min-h-12 w-full items-center justify-between gap-3 bg-white p-3 text-left hover:bg-emerald-50" onClick={() => {
        if (record.items.length && p.currency !== currency) { setMessage("Farklı para birimindeki ürünleri ayrı satışlara ekleyin."); return; }
        const old = record.items.find(line => line.productId === p.id);
        change({ items: old ? record.items.map(line => line.productId === p.id ? { ...line, quantity: line.quantity + 1 } : line) : [...record.items, { productId: p.id, quantity: 1, unitPrice: p.salePrice, manualShortShipment: false }] }); setSelected(p.name);
      }}><span><b>{p.name}</b><small className="block">{p.sku} · {p.unit} · Kullanılabilir: {p.available[record.warehouseId] ?? 0}</small></span><span className="flex shrink-0 items-center gap-2">{money(p.salePrice, p.currency)}<Plus className="size-4" /></span></button>)}{!filtered.length && <p className="p-3 text-sm">Ürün bulunamadı.</p>}</div>}
    </section>
    <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead><tr>{["Ürün", "Miktar", "Birim fiyat (KDV hariç)", "KDV", "Tutar", ""].map((s, i) => <th key={i} className="border-b p-2">{s}</th>)}</tr></thead><tbody>{record.items.map((line, i) => {
      const p = products.find(p => p.id === line.productId);
      return <tr key={line.productId} className={line.manualShortShipment ? "bg-rose-50" : ""}><td className="border-b p-2"><b>{p?.name ?? "Ürün pasif / bulunamadı"}</b><small className="block">{p?.sku} · {p?.unit}</small><label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={line.manualShortShipment} onChange={e => lineChange(i, { manualShortShipment: e.target.checked, manualMissingQuantity: undefined })} />Eksik Sevk</label>{line.manualShortShipment && <label className="mt-1 grid gap-1 text-xs">Eksik miktar<input aria-label={`${p?.name} eksik miktar`} type="number" inputMode="decimal" min="0.000001" max={line.quantity} step="any" value={line.manualMissingQuantity ?? ""} onChange={e => lineChange(i, { manualMissingQuantity: e.target.value ? Number(e.target.value) : undefined })} className="h-9 w-28 rounded border px-2" /></label>}</td><td className="border-b p-2"><input aria-label={`${p?.name} miktar`} type="number" inputMode="decimal" min="0.000001" step="any" value={line.quantity || ""} onChange={e => lineChange(i, { quantity: Number(e.target.value) })} className="h-10 w-24 rounded-md border px-2" /></td><td className="border-b p-2"><input aria-label={`${p?.name} birim fiyat`} type="number" inputMode="decimal" min="0" step="0.01" value={line.unitPrice} onChange={e => lineChange(i, { unitPrice: Number(e.target.value) })} className="h-10 w-28 rounded-md border px-2" /></td><td className="border-b p-2">%{p?.vatRate ?? "-"}</td><td className="border-b p-2">{money(line.quantity * line.unitPrice * (1 + (p?.vatRate ?? 0) / 100), currency)}</td><td className="border-b p-2"><Button type="button" variant="outline" size="icon" title="Ürünü çıkar" onClick={() => change({ items: record.items.filter((_, index) => index !== i) })}><Trash2 className="size-4" /></Button></td></tr>;
    })}</tbody></table>{!record.items.length && <p className="p-6 text-sm">Satışa henüz ürün eklenmedi.</p>}</div>
    <div className="flex justify-end text-lg font-semibold">KDV dahil toplam: {money(totals, currency)}</div>
    <label className="grid gap-1 text-sm font-semibold">Açıklama<textarea value={record.notes} onChange={e => change({ notes: e.target.value })} maxLength={1000} className="min-h-20 rounded-md border bg-white p-3 font-normal" /></label>
    <div className="flex flex-wrap gap-2"><Button disabled={busy || !record.customerId} onClick={() => void save("save")}><Save className="size-4" />Taslağı Kaydet</Button>{record.saved && !dirty && <Button asChild variant="outline"><a href={`/orders/external/${record.id}/pdf`} target="_blank" rel="noreferrer"><FileDown className="size-4" />PDF Al</a></Button>}<Button variant="outline" disabled={busy || dirty || !record.saved} onClick={() => void save("submit")}><Send className="size-4" />Onayla ve Merkeze Gönder</Button>{record.saved && <Button variant="outline" disabled={busy} onClick={() => { if (window.confirm("Taslak iptal edilsin mi?")) void save("cancel"); }}>Taslağı İptal Et</Button>}</div>
    {message && <p role="status" className="text-sm font-semibold">{message}</p>}
  </div>;
}
