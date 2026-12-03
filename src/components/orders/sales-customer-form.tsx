"use client";
import { useActionState } from "react";
import { Save } from "lucide-react";
import { saveSalesCustomer } from "@/app/orders/external/actions";
import { Button } from "@/components/ui/button";

export type SalesCustomerFields = { id: string; name: string; phone: string | null; email: string | null; taxNumber: string | null; taxOffice: string | null; address: string | null; city: string | null; district: string | null; parasutContactId: string | null; isActive: boolean };
export function SalesCustomerForm({ customer }: { customer?: SalesCustomerFields | null }) {
  const [state, action, pending] = useActionState(saveSalesCustomer.bind(null, customer?.id ?? ""), { ok: false, message: "" });
  const fields = [["name", "Müşteri adı / unvanı"], ["phone", "Telefon"], ["email", "E-posta"], ["taxNumber", "Vergi / kimlik numarası"], ["taxOffice", "Vergi dairesi"], ["city", "İl"], ["district", "İlçe"], ["address", "Fatura / teslimat adresi"], ["parasutContactId", "Paraşüt müşteri kimliği"]] as const;
  return <form action={action} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {fields.map(([key, label]) => <label key={key} className="grid gap-1 text-sm font-semibold">{label}<input name={key} type={key === "email" ? "email" : "text"} required={key === "name"} maxLength={key === "address" ? 500 : 200} defaultValue={customer?.[key] ?? ""} className="h-10 min-w-0 rounded-md border bg-white px-3 font-normal" /></label>)}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={customer?.isActive ?? true} />Aktif müşteri</label>
    <div className="flex items-end"><Button disabled={pending}><Save className="size-4" />{pending ? "Kaydediliyor..." : "Müşteriyi Kaydet"}</Button></div>
    {state.message && <p role="status" className={`sm:col-span-2 xl:col-span-3 text-sm ${state.ok ? "text-emerald-700" : "text-rose-700"}`}>{state.message}</p>}
  </form>;
}
