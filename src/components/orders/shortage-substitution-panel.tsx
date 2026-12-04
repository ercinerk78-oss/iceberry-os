"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveShortageSubstitution, runShortageSubstitution } from "@/app/orders/admin/substitution-actions";
import type { SubstitutionOptions } from "@/lib/shortage-substitution";

export function ShortageSubstitutionPanel({ orderId, itemId }: { orderId: string; itemId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [data, setData] = useState<SubstitutionOptions | null>(null);
  const [searched, setSearched] = useState(false);
  const [query, setQuery] = useState(""), [selected, setSelected] = useState(""), [quantity, setQuantity] = useState(""), [note, setNote] = useState(""), [message, setMessage] = useState("");
  async function load(search = query) {
    setBusy(true); setMessage("");
    try {
      const params = new URLSearchParams({ orderId, itemId, q: search.trim() });
      const response = await fetch(`/api/orders/substitutions?${params}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) { setMessage(typeof body.error === "string" ? body.error : "Muadil siparişler okunamadı."); return; }
      setData(body as SubstitutionOptions); setSelected(""); setQuantity(""); setSearched(search.trim().length >= 3);
    } catch { setMessage("Muadil siparişler okunamadı. Oturumunuzu ve sipariş durumunu kontrol edin."); }
    finally { setBusy(false); }
  }
  const candidate = data?.orders.flatMap(order => order.items.map(item => ({ ...item, orderNumber: order.orderNumber }))).find(item => item.id === selected);
  async function save() {
    if (busy || !candidate) return;
    setBusy(true);
    try {
      const result = await saveShortageSubstitution({ sourceOrderId: orderId, sourceItemId: itemId, replacementItemId: selected, replacementQuantity: Number(quantity), note });
      setMessage(result.message);
      if (result.ok) { await load(""); setMessage(result.message); router.refresh(); }
    } catch { setMessage("Muadil bağlantısı kaydedilemedi. Sayfayı yenileyip kontrol edin."); }
    finally { setBusy(false); }
  }
  async function command(value: "check" | "cancel") {
    if (!data?.plan || busy) return;
    if (value === "cancel" && !window.confirm("Bekleyen muadil bağlantısı iptal edilsin mi? Eski eksik sevk açık kalacak.")) return;
    setBusy(true);
    try {
      const result = await runShortageSubstitution({ id: data.plan.id, command: value });
      if (result.ok) { await load(""); router.refresh(); }
      setMessage(result.message);
    } catch { setMessage("İşlem tamamlanamadı. Sayfayı yenileyip kontrol edin."); }
    finally { setBusy(false); }
  }
  return <div className="mt-2 max-w-lg space-y-3 font-normal text-gray-950">
    <Button size="sm" variant="outline" disabled={busy} onClick={() => { setOpen(value => !value); if (!open) void load(""); }}><ArrowLeftRight className="size-4" />{open ? "Muadil Bağlantısını Gizle" : "Muadil Ürünle Tamamla"}</Button>
    {open && <div className="space-y-3 border-l-2 border-amber-400 pl-3 text-sm">
      {data?.source && <p><b>Eski eksik:</b> {data.source.productName} · {data.source.quantity ?? "Miktar belirtilmemiş"} {data.source.unit}</p>}
      {data?.plan ? <>
        <p className="font-semibold">{data.plan.status === "COMPLETED" ? "Muadil ürünle tamamlandı" : "Muadil sevki bekleniyor"}</p>
        <p>{data.plan.orderNumber} · {data.plan.productName} · {data.plan.replacementQuantity} {data.plan.unit}<span className="block">Sipariş kaleminin fiili sevki: {data.plan.shippedQuantity} {data.plan.unit}</span></p>
        <p className="whitespace-pre-wrap break-words">{data.plan.note}</p>
        {data.plan.status === "WAITING" && <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={() => void command("check")}>Sevkiyatı Kontrol Et</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void command("cancel")}>Bağlantıyı İptal Et</Button></div>}
      </> : <>
        <label className="grid gap-1 font-semibold">Bağlanacak sipariş numarası<input value={query} maxLength={100} onChange={event => { setQuery(event.target.value); setSearched(false); }} placeholder="Sipariş numarası ara" onKeyDown={event => { if (event.key === "Enter" && !busy && query.trim().length >= 3) { event.preventDefault(); void load(); } }} className="h-10 min-w-0 rounded-md border bg-white px-2 font-normal" /></label>
        <Button size="sm" variant="outline" disabled={busy || query.trim().length < 3} onClick={() => void load()}><Search className="size-4" />Sipariş Ara</Button>
        {searched && !data?.orders.length && <p className="text-sm">Bu müşteriye ait kullanılabilir muadil ürün kalemi bulunamadı.</p>}
        <label className="grid gap-1 font-semibold">Muadil ürün<select disabled={busy || !data?.orders.length} value={selected} onChange={event => { setSelected(event.target.value); const item = data?.orders.flatMap(order => order.items).find(item => item.id === event.target.value); setQuantity(item ? String(item.quantity) : ""); }} className="h-10 min-w-0 max-w-full rounded-md border bg-white px-2 font-normal"><option value="">Ürün seçin</option>{data?.orders.map(order => <optgroup key={order.id} label={order.orderNumber}>{order.items.map(item => <option key={item.id} value={item.id}>{item.productName} · {item.sku} · {item.quantity} {item.unit}</option>)}</optgroup>)}</select></label>
        <label className="grid gap-1 font-semibold">Yerine gönderilecek miktar<input type="number" inputMode="decimal" min="0.000001" step="any" max={candidate?.quantity} value={quantity} onChange={event => setQuantity(event.target.value)} className="h-10 min-w-0 rounded-md border bg-white px-2 font-normal" /></label>
        <label className="grid gap-1 font-semibold">Açıklama<textarea minLength={3} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} className="min-h-20 min-w-0 rounded-md border bg-white p-2 font-normal" /></label>
        {candidate && <p className="break-words">{data?.source.quantity} {data?.source.unit} {data?.source.productName} yerine → {candidate.orderNumber} / {quantity || "0"} {candidate.unit} {candidate.productName}</p>}
        <Button size="sm" disabled={busy || !candidate || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0 || Number(quantity) > candidate.quantity || note.trim().length < 3} onClick={() => void save()}>Muadil Bağlantısını Kaydet</Button>
      </>}
      <p className="text-xs text-muted-foreground">Yalnız merkeze gönderilmiş aynı müşterinin siparişleri bağlanır. Borç, yeterli fiili sevkten sonra kapanır; bu bağlantı stoktan düşmez, fiyat veya fatura tutarını değiştirmez.</p>
    </div>}
    {message && <p role="status" className="text-xs">{message}</p>}
  </div>;
}
