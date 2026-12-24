"use client";
import { useActionState } from "react";
import { updatePurchaseUnitPriceAction } from "@/app/procurement/actions";
import { Button } from "@/components/ui/button";

export function PurchaseUnitPriceForm({ itemId, unitPrice, version, productVersion }: { itemId: string; unitPrice: string; version: string; productVersion: string }) {
  const [state, action, pending] = useActionState(updatePurchaseUnitPriceAction, { ok: false, message: "" });
  return <form action={action} className="mt-2 grid min-w-52 gap-2 rounded-md border bg-white p-3">
    <input type="hidden" name="itemId" value={itemId} /><input type="hidden" name="version" value={version} /><input type="hidden" name="productVersion" value={productVersion} />
    <label className="text-xs font-semibold">Birim fiyat (KDV hariç)<input name="unitPrice" required type="text" inputMode="decimal" defaultValue={unitPrice.replace(".", ",")} className="mt-1 h-9 w-full rounded border px-2" /></label>
    {state.message ? <p role="status" className={state.ok ? "text-emerald-700" : "text-rose-700"}>{state.message}</p> : null}
    <Button size="sm" disabled={pending}>{pending ? "Kaydediliyor…" : "Fiyatı Kaydet"}</Button>
  </form>;
}
