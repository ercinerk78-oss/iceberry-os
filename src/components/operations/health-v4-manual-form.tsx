"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveHealthDraftAction } from "@/app/operations/health/actions";
import type { ManualHealthInputs } from "@/lib/operations/health-v4-manual";

const groups = [
  ["google", "Google Yorumları", [["stars", "Yıldız (1–5)"], ["reviews", "Yorum sayısı"], ["target", "Hedef yorum sayısı"]]],
  ["complaints", "Müşteri Şikâyetleri", [["light", "Hafif şikâyet"], ["medium", "Orta şikâyet"], ["critical", "Kritik şikâyet"], ["overdue", "Süresi geçen şikâyet"]]],
  ["social", "Sosyal Medya", [["planned", "Planlanan paylaşım"], ["actual", "Yapılan paylaşım"], ["quality", "Kalite puanı"], ["engagement", "Etkileşim oranı (%)"], ["reference", "Referans etkileşim (%)"], ["brand", "Marka uyum puanı"]]],
  ["instagram", "Instagram Takipçileri", [["previous", "Dönem öncesi takipçi"], ["current", "İki aylık dönem sonu takipçi"]]],
] as const;
const inputClass = "mt-1 block h-10 w-full rounded-md border bg-white px-3 text-sm";

export function HealthManualForm({ branchId, month, initial, version, locked }: { branchId: string; month: string; initial: ManualHealthInputs; version: string; locked: boolean }) {
  const [state, action, pending] = useActionState(saveHealthDraftAction, { message: "", version });
  const [values, setValues] = useState<Record<string, Record<string, unknown>>>(() => Object.fromEntries(groups.map(([key]) => [key, { ...initial[key] }])));
  const [platforms, setPlatforms] = useState(() => (initial.delivery ?? []).map((row, index) => ({ ...row, key: index })));
  const inputs: Record<string, unknown> = {};
  for (const [key] of groups) {
    const entries = Object.entries(values[key]).filter(([, value]) => value !== "" && value !== undefined);
    if (entries.some(([name]) => name !== "confirmed")) inputs[key] = Object.fromEntries(entries.map(([name, value]) => [name, name === "confirmed" ? value : Number(value)]));
  }
  if (platforms.length) inputs.delivery = platforms.map(({ name, stars, reviews }) => ({ name, stars, reviews }));
  return <section className="border-t pt-5">
    <h2 className="text-lg font-semibold">İki Aylık Manuel Veriler</h2>
    <form action={action} className="mt-4 space-y-5">
      <input type="hidden" name="branchId" value={branchId} /><input type="hidden" name="month" value={month} />
      <input type="hidden" name="version" value={state.version} /><input type="hidden" name="inputs" value={JSON.stringify(inputs)} />
      <fieldset disabled={locked || pending} className="space-y-5 disabled:opacity-60">
        {groups.map(([key, title, fields]) => <fieldset key={key} className="border-b pb-5">
          <legend className="mb-3 font-semibold">{title}</legend>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map(([name, label]) => <label key={name} className="min-w-0 text-sm">{label}<input type="number" min="0" step="any" value={String(values[key][name] ?? "")} onChange={event => setValues(old => ({ ...old, [key]: { ...old[key], [name]: event.target.value } }))} className={inputClass} /></label>)}</div>
          {key === "complaints" ? <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={values[key].confirmed === true} onChange={event => setValues(old => ({ ...old, [key]: { ...old[key], confirmed: event.target.checked } }))} />Şikâyet sayılarını doğruladım</label> : null}
        </fieldset>)}
        <fieldset className="space-y-3"><legend className="mb-3 font-semibold">Paket Servis</legend>
          {platforms.map((row, index) => <div key={row.key} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <label className="text-sm">Platform<input value={row.name} onChange={event => setPlatforms(old => old.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} className={inputClass} /></label>
            {(["stars", "reviews"] as const).map(name => <label className="text-sm" key={name}>{name === "stars" ? "Yıldız (1–5)" : "Yorum sayısı"}<input type="number" min="1" step={name === "stars" ? "0.01" : "1"} value={row[name]} onChange={event => setPlatforms(old => old.map((item, i) => i === index ? { ...item, [name]: Number(event.target.value) } : item))} className={inputClass} /></label>)}
            <Button type="button" variant="outline" aria-label="Platformu kaldır" title="Platformu kaldır" onClick={() => setPlatforms(old => old.filter((_, i) => i !== index))}><Trash2 className="size-4" /></Button>
          </div>)}
          <Button type="button" variant="outline" onClick={() => setPlatforms(old => [...old, { key: Date.now(), name: "", stars: 1, reviews: 1 }])}><Plus className="size-4" />Platform Ekle</Button>
        </fieldset>
        <Button type="submit">{pending ? "Kaydediliyor…" : "Taslağı Kaydet"}</Button>
      </fieldset>
      {state.message ? <p role="status" className="text-sm">{state.message}</p> : null}
      {locked ? <p className="text-sm">Bu değerlendirme düzenlemeye kapalı.</p> : null}
    </form>
  </section>;
}
