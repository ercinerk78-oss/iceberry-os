"use client";
import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveMachineServiceRecord } from "@/app/warehouse/machines/actions";
import { faultStatusLabels, outcomeLabels, serviceKindLabels, severityLabels, turkishServiceTime } from "@/lib/machines/fault-domain";

const field = "h-10 w-full min-w-0 rounded-md border bg-white px-2 font-normal";
const area = "w-full min-w-0 rounded-md border p-2 font-normal";
const localNow = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 19);
type Category = { id: string; name: string; isActive: boolean; version: number };
type Repair = { id: string; version: number; status: string; outcome: string | null; workPerformed: string | null; replacedParts: string | null; serviceProvider: string | null; repairNotes: string | null; repairCost: string | null; currency: string };

export function MachineServiceForm({ machineId, machineVersion, categories, record }: { machineId: string; machineVersion: number; categories: Category[]; record?: Repair }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState(record?.status === "REPAIRED" ? "CLOSED" : record?.status === "IN_REPAIR" ? "REPAIRED" : record?.status === "WAITING_FOR_SERVICE" ? "IN_REPAIR" : "WAITING_FOR_SERVICE");
  const [time] = useState(localNow);
  const done = ["REPAIRED", "CLOSED"].includes(status);
  async function submit(form: FormData) {
    const get = (key: string) => String(form.get(key) ?? "").trim();
    const occurredAt = turkishServiceTime(get("occurredAt"));
    if (!occurredAt) { setMessage("Geçerli tarih ve saat girin."); return; }
    const raw = record ? { faultId: record.id, version: record.version, status, occurredAt, reason: get("reason"),
      ...(done ? { outcome: get("outcome"), workPerformed: get("workPerformed"), replacedParts: get("replacedParts"), repairNotes: get("repairNotes"), serviceProvider: get("serviceProvider"),
        ...(get("repairCost") ? { repairCost: get("repairCost").replace(",", ".") } : {}), currency: get("currency") } : {}) } :
      { machineId, machineVersion, kind: get("kind"), categoryId: get("categoryId"), severity: get("severity"), description: get("description"), reportedAt: occurredAt, stopsOperation: form.get("stopsOperation") === "on" };
    setBusy(true);
    try {
      const result = await saveMachineServiceRecord(raw, record ? "update" : "create");
      setMessage(result.message);
      if (result.ok) router.refresh();
    } catch { setMessage("İşlem kaydedilemedi. Bağlantınızı ve oturumunuzu kontrol edin."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); startTransition(() => { void submit(form); }); }} className="space-y-3 py-3 text-sm"><fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
    {!record ? <>
      <label className="grid gap-1">Kayıt türü<select name="kind" className={field} defaultValue="FAULT">{Object.entries(serviceKindLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="grid gap-1">Kategori<select name="categoryId" className={field} required defaultValue=""><option value="">Kategori seçin</option>{categories.filter(c => c.isActive).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="grid gap-1">Önem seviyesi<select name="severity" defaultValue="MEDIUM" className={field}>{Object.entries(severityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="stopsOperation" defaultChecked />Makine çalışamıyor</label>
      <label className="grid gap-1 sm:col-span-2">Arıza / bakım açıklaması<textarea name="description" required minLength={3} maxLength={4000} className={area} /></label>
    </> : <>
      <label className="grid gap-1">Yeni aşama<select name="status" value={status} onChange={e => setStatus(e.target.value)} className={field}>
        {Object.entries(faultStatusLabels).filter(([key]) => key !== "OPEN" && (record.status !== "REPAIRED" || key === "CLOSED") && (record.status !== "IN_REPAIR" || key !== "WAITING_FOR_SERVICE") && key !== record.status).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="grid gap-1">İşlem gerekçesi<textarea name="reason" minLength={3} maxLength={1000} required className={area} /></label>
      {done && <>
        <label className="grid gap-1">Sonuç<select name="outcome" defaultValue={record.outcome ?? "REPAIRED"} className={field}>{Object.entries(outcomeLabels).filter(([key]) => status !== "REPAIRED" || key === "REPAIRED").filter(([key]) => record.status !== "REPAIRED" || key === "REPAIRED").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="grid gap-1">Onarımı / bakımı yapan kişi veya servis<input name="serviceProvider" defaultValue={record.serviceProvider ?? ""} maxLength={200} required className={field} /></label>
        <label className="grid gap-1">Yapılan işlem<textarea name="workPerformed" defaultValue={record.workPerformed ?? ""} maxLength={4000} required className={area} /></label>
        <label className="grid gap-1">Değiştirilen parçalar<textarea name="replacedParts" defaultValue={record.replacedParts ?? ""} maxLength={4000} className={area} /></label>
        <label className="grid gap-1">Teknik servis açıklaması<textarea name="repairNotes" defaultValue={record.repairNotes ?? ""} maxLength={4000} className={area} /></label>
        <label className="grid gap-1">Onarım / bakım maliyeti<input name="repairCost" defaultValue={record.repairCost ?? ""} inputMode="decimal" placeholder="0,00" className={field} /></label>
        <label className="grid gap-1">Para birimi<select name="currency" defaultValue={record.currency} className={field}><option value="TRY">TL</option><option value="EUR">EUR</option><option value="USD">USD</option></select></label>
      </>}
    </>}
    <label className="grid gap-1">{record ? "İşlem tarihi ve saati" : "Arıza / bakım tarihi ve saati"}<input name="occurredAt" type="datetime-local" step="1" defaultValue={time} required className={field} /></label>
  </fieldset><Button disabled={busy}><Wrench className="size-4" />{busy ? "Kaydediliyor..." : record ? "Aşamayı Kaydet" : "Arıza / Bakım Kaydı Oluştur"}</Button>{message && <p role="status">{message}</p>}</form>;
}

export function MachineCategoryForm({ category }: { category?: Category }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const router = useRouter();
  return <form action={async form => {
    setBusy(true);
    try {
      const result = await saveMachineServiceRecord({ ...(category ? { id: category.id, version: category.version } : {}), name: String(form.get("name") ?? ""), isActive: form.get("isActive") === "on" }, "category");
      setMessage(result.message); if (result.ok) router.refresh();
    } catch { setMessage("Kategori kaydedilemedi."); } finally { setBusy(false); }
  }} className="flex flex-wrap items-end gap-2 border-b py-3 text-sm"><label className="grid gap-1">Kategori adı<input name="name" defaultValue={category?.name ?? ""} required minLength={2} maxLength={100} className={field} /></label><label className="flex items-center gap-2 py-2"><input name="isActive" type="checkbox" defaultChecked={category?.isActive ?? true} />Aktif</label><Button disabled={busy} variant="outline"><Save className="size-4" />Kaydet</Button>{message && <p role="status">{message}</p>}</form>;
}
