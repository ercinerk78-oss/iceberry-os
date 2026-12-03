"use client";
import { useActionState } from "react";
import { FileCheck2 } from "lucide-react";
import { externalInvoiceCommand } from "@/app/orders/external/actions";
import { Button } from "@/components/ui/button";

export function ExternalInvoiceForm({ orderId, configured }: { orderId: string; configured: boolean }) {
  const [state, action, pending] = useActionState(externalInvoiceCommand.bind(null, orderId), { ok: false, message: "" });
  return <form action={action} className="flex flex-wrap items-end gap-3">
    <Button name="command" value="create" disabled={pending || !configured} onClick={event => { if (!window.confirm("Fiilen sevk edilmiş, henüz faturalanmamış ürünler için Paraşüt satış faturası oluşturulsun mu?")) event.preventDefault(); }}><FileCheck2 className="size-4" />Sevk Edilen Ürünleri Faturala</Button>
    <label className="grid gap-1 text-sm font-semibold">Mevcut Paraşüt fatura kimliği<input name="invoiceId" inputMode="numeric" className="h-10 rounded-md border px-3 font-normal" /></label><Button variant="outline" name="command" value="match" disabled={pending || !configured}>Mevcut Faturayı Doğrula ve Eşleştir</Button>
    {!configured && <p className="w-full text-sm text-amber-800">Paraşüt bağlantısı yapılandırılmamış. Fatura oluşturma ve doğrulama kullanılamıyor.</p>}
    {state.message && <p role="status" className={`w-full text-sm ${state.ok ? "text-emerald-700" : "text-rose-700"}`}>{state.message}</p>}
  </form>;
}
