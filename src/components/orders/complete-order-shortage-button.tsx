"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { finishOrderShortage } from "@/app/orders/admin/shortage-actions";
import { ShortageSubstitutionPanel } from "@/components/orders/shortage-substitution-panel";

export function CompleteOrderShortageButton({ orderId, itemId, hasPendingSubstitution = false }: { orderId: string; itemId: string; hasPendingSubstitution?: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [done, setDone] = useState(false), [message, setMessage] = useState("");
  async function finish() {
    if (busy || done) return;
    setBusy(true);
    try {
      const result = await finishOrderShortage({ orderId, itemId, confirmed: true });
      setMessage(result.message);
      if (result.ok) { setDone(true); setConfirm(false); router.refresh(); }
    } catch { setMessage("İşlem tamamlanamadı. Oturumunuzu kontrol edip yeniden deneyin."); }
    finally { setBusy(false); }
  }
  return <div className="mt-2 max-w-sm space-y-2">
    {hasPendingSubstitution ? <p className="text-sm font-semibold text-amber-800">Muadil sevki bekleniyor</p> : confirm ? <>
      <p className="text-xs font-normal text-gray-800">Eksik ürünlerin teslimi tamamlandı mı? Bu işlem yalnız takibi kapatır; stoktan düşmez ve fatura oluşturmaz. Gerçek stok çıkışının sevkiyat kaydında işlendiğinden emin olun.</p>
      <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={busy} onClick={() => void finish()}>{busy ? "Kaydediliyor..." : "Tamamlandığını Onayla"}</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>Vazgeç</Button></div>
    </> : <Button type="button" size="sm" variant="outline" disabled={busy || done} onClick={() => setConfirm(true)}><CheckCircle2 className="size-4" />{done ? "Eksik Sevk Tamamlandı" : "Eksik Sevki Tamamla"}</Button>}
    <ShortageSubstitutionPanel orderId={orderId} itemId={itemId} />
    {message && <p role="status" className="text-xs font-normal">{message}</p>}
  </div>;
}
