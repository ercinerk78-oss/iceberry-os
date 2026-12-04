"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { CustomerShortage } from "@/lib/order-shortage-tracking";

export function CustomerShortageWarning({ branchId, salesCustomerId, excludeOrderId }: { branchId?: string; salesCustomerId?: string; excludeOrderId: string }) {
  const key = `${branchId ?? ""}:${salesCustomerId ?? ""}:${excludeOrderId}`;
  const [result, setResult] = useState<{ key: string; items: CustomerShortage[]; error?: string } | null>(null);
  useEffect(() => {
    if (!branchId && !salesCustomerId) return;
    const controller = new AbortController();
    let sequence = 0;
    async function refresh() {
      const request = ++sequence;
      const query = new URLSearchParams({ excludeOrderId });
      if (branchId) query.set("branchId", branchId);
      if (salesCustomerId) query.set("salesCustomerId", salesCustomerId);
      try {
        const response = await fetch(`/api/orders/shortages?${query}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("read failed");
        const data = await response.json() as { items: CustomerShortage[] };
        if (!controller.signal.aborted && request === sequence) setResult({ key, items: data.items });
      } catch {
        if (!controller.signal.aborted && request === sequence) setResult({ key, items: [], error: "Önceki eksik sevkler kontrol edilemedi. Uyarı bulunmadığı varsayılmamalıdır." });
      }
    }
    void refresh();
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    const timer = window.setInterval(focus, 30000);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("focus", focus); };
  }, [branchId, salesCustomerId, excludeOrderId, key]);
  if (!branchId && !salesCustomerId) return null;
  if (result?.key !== key) return <p role="status" className="text-sm text-muted-foreground">Önceki eksik sevkler kontrol ediliyor...</p>;
  if (result.error) return <p role="alert" className="border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950">{result.error}</p>;
  if (!result.items.length) return null;
  return <section aria-label="Önceki eksik sevkler" className="min-w-0 space-y-2 border-l-4 border-rose-500 bg-rose-50 p-4 text-rose-950">
    <h2 className="flex items-start gap-2 font-bold"><AlertTriangle className="mt-0.5 size-5 shrink-0" />Bu müşterinin daha önceden eksik kalan sevki bulunmaktadır.</h2>
    <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">{result.items.map(item => <li key={item.id} className="break-words"><b>{item.productName}</b> · {item.sku} · Kalan: {item.quantity === null ? "Miktar belirtilmemiş" : item.quantity.toLocaleString("tr-TR", { maximumFractionDigits: 6 })} {item.unit}{item.orderNumber ? ` · ${item.orderNumber}` : " · Manuel eksik sevk"}</li>)}</ul>
  </section>;
}
