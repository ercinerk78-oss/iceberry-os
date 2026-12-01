"use client";

import { useActionState } from "react";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { simulateHealthSupplyAction } from "@/app/operations/health/actions";

export function HealthSupplyCalculator() {
  const [state, action, pending] = useActionState(simulateHealthSupplyAction, { message: "", result: null });
  return <section className="space-y-3 border-t pt-5">
    <h2 className="text-lg font-semibold">Tedarik Hesabı · Deneme</h2>
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 text-sm">İki aylık ciro (KDV dahil)<input required type="number" step="0.01" min="0.01" max="1000000000000" name="grossRevenue" className="mt-1 block h-10 w-full rounded-md border px-3" /></label>
      <label className="min-w-0 text-sm">Merkez alımı (KDV dahil, iadeler düşülmüş)<input required type="number" step="0.01" min="0" max="1000000000000" name="grossPurchases" className="mt-1 block h-10 w-full rounded-md border px-3" /></label>
      <Button disabled={pending}><Calculator className="size-4" />{pending ? "Hesaplanıyor…" : "Hesapla"}</Button>
    </form>
    {state.message ? <p role="status" className="text-sm">{state.message}</p> : null}
    {state.result ? <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{([
      ["expectedAmount", "Hedef alım (%27)", "TRY"], ["actualRatio", "Gerçekleşen alım oranı", "%"], ["coverage", "Hedefi karşılama", "%"], ["shortfall", "Hedefe kalan alım", "TRY"], ["testScore", "Deneme kriter puanı", "/100"],
    ] as const).map(([key, label, unit]) => <div key={key} className="min-w-0 border-l-2 pl-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="break-words font-semibold">{Number(state.result![key]).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} {unit === "TRY" ? "TL" : unit}</dd></div>)}</dl> : null}
  </section>;
}
