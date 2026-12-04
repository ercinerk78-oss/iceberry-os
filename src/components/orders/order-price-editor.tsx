"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Save, X, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "@/lib/warehouse";
import { repriceOrderLines } from "@/lib/order-pricing";
import { saveOrderPrices } from "@/app/orders/admin/price-actions";

type Item = { id: string; productName: string; sku: string; quantity: number; unit: string; unitPrice: number; vatRate: number };
export function OrderPriceEditor({ orderId, updatedAt, items, grandTotal, currency, blockedReason }: { orderId: string; updatedAt: string; items: Item[]; grandTotal: number; currency: string; blockedReason: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(false);
  const [prices, setPrices] = useState(() => Object.fromEntries(items.map(item => [item.id, String(item.unitPrice)])));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(updatedAt);
  const inputPrices = items.map(item => ({ id: item.id, expectedUnitPrice: item.unitPrice, unitPrice: prices[item.id]?.trim() ? Number(prices[item.id]) : NaN }));
  let calculation: ReturnType<typeof repriceOrderLines> | null = null;
  try { calculation = repriceOrderLines(items, inputPrices); } catch { /* Invalid input stays editable until corrected. */ }
  const valid = calculation && reason.trim().length >= 3;
  const unitMoney = (value: number) => `${value.toLocaleString("tr-TR", { maximumFractionDigits: 9 })} ${currency}`;
  async function save() {
    if (busy || !review || !valid) return;
    setBusy(true); setMessage("");
    try {
      const result = await saveOrderPrices({ orderId, expectedUpdatedAt: version, reason, items: inputPrices });
      setMessage(result.message);
      if (result.ok) { setVersion(result.updatedAt ?? version); setOpen(false); setReview(false); router.refresh(); }
    } catch { setMessage("Fiyatlar kaydedilemedi. Oturumunuzu kontrol edip sayfayı yenileyin."); }
    finally { setBusy(false); }
  }
  return <section className="min-w-0 space-y-3 border-y py-4" aria-label="Sipariş fiyat düzenleme">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Sipariş Fiyatları</h2>{!open && <Button type="button" variant="outline" disabled={!!blockedReason} onClick={() => { setOpen(true); setMessage(""); }}><Pencil className="size-4" />Fiyatları Düzenle</Button>}</div>
    {blockedReason && <p className="text-sm text-muted-foreground">{blockedReason}</p>}
    {open && <>
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr>{["Ürün", "Miktar", "KDV", "Eski birim fiyat", "Yeni birim fiyat (KDV hariç)", "Yeni tutar (KDV dahil)"].map(label => <th key={label} className="border-b p-2">{label}</th>)}</tr></thead><tbody>{items.map(item => <tr key={item.id}><td className="border-b p-2 font-medium">{item.productName}<span className="block text-xs font-normal">{item.sku}</span></td><td className="border-b p-2">{item.quantity.toLocaleString("tr-TR")} {item.unit}</td><td className="border-b p-2">%{item.vatRate}</td><td className="border-b p-2">{unitMoney(item.unitPrice)}</td><td className="border-b p-2">{review ? unitMoney(Number(prices[item.id])) : <input aria-label={`${item.productName} KDV hariç birim fiyat`} disabled={busy} type="number" inputMode="decimal" step="any" min="0" max="1000000000" value={prices[item.id] ?? ""} onChange={event => setPrices(previous => ({ ...previous, [item.id]: event.target.value }))} className="h-10 w-36 rounded-md border bg-white px-2" />}</td><td className="border-b p-2">{calculation ? money(calculation.lines.find(line => line.id === item.id)!.lineTotal, currency) : "Geçersiz fiyat"}</td></tr>)}</tbody></table></div>
      <label className="grid gap-1 text-sm font-semibold">Değişiklik açıklaması<textarea disabled={busy || review} minLength={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} className="min-h-20 rounded-md border bg-white p-3 font-normal" /></label>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">{[["Eski genel toplam", money(grandTotal, currency)], ["Yeni ara toplam", calculation ? money(calculation.subtotal, currency) : "-"], ["Yeni KDV toplamı", calculation ? money(calculation.vatTotal, currency) : "-"], ["Yeni genel toplam", calculation ? money(calculation.grandTotal, currency) : "-"]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>
      <div className="flex flex-wrap gap-2">{review ? <><Button disabled={busy || !valid} onClick={() => void save()}><Save className="size-4" />{busy ? "Kaydediliyor..." : "Onayla ve Fiyatları Kaydet"}</Button><Button variant="outline" disabled={busy} onClick={() => setReview(false)}><ArrowLeft className="size-4" />Düzenlemeye Dön</Button></> : <Button disabled={!valid || busy} onClick={() => setReview(true)}>Değişiklikleri İncele</Button>}<Button variant="ghost" disabled={busy} onClick={() => { setOpen(false); setReview(false); setPrices(Object.fromEntries(items.map(item => [item.id, String(item.unitPrice)]))); setReason(""); }}><X className="size-4" />Vazgeç</Button></div>
    </>}
    {message && <p role="status" className="text-sm font-semibold">{message}</p>}
  </section>;
}
