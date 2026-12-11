"use client";
import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Save, Upload } from "lucide-react";
import { saveMachine, previewMachineImport } from "@/app/warehouse/machines/actions";
import { machineSchema, commandSchema, locationLabels, technicalLabels, transferReasons } from "@/lib/machines/domain";
import { turkishServiceTime } from "@/lib/machines/fault-domain";

type Options = { hotels: { id: string; branchName: string }[]; warehouses: { id: string; name: string }[] };
type Row = Record<string, string>;
const field = "h-10 w-full min-w-0 rounded-md border bg-white px-2 font-normal";
function LocationFields({ options, prefix = "", row = {} }: { options: Options; prefix?: string; row?: Row }) {
  const initial = Object.entries(locationLabels).find(([key, label]) => row.locationType === key || row.locationType === label)?.[0];
  const [type, setType] = useState(row.locationType ? initial && initial !== "IN_TRANSIT" ? initial : "" : "WAREHOUSE");
  return <>
    <label className="grid gap-1">Konum türü<select name={`${prefix}locationType`} value={type} onChange={event => setType(event.target.value)} required className={field}>
      <option value="">Konum türü seçin</option>
      {Object.entries(locationLabels).filter(([key]) => key !== "IN_TRANSIT").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    {type === "HOTEL" ? <label className="grid gap-1">Otel<select name={`${prefix}branchId`} defaultValue={row.locationId ?? ""} required className={field}><option value="">Otel seçin</option>{options.hotels.map(h => <option key={h.id} value={h.id}>{h.branchName}</option>)}</select></label> : type === "WAREHOUSE" ?
      <label className="grid gap-1">Depo<select name={`${prefix}warehouseId`} defaultValue={row.locationId ?? ""} required className={field}><option value="">Depo seçin</option>{options.warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label> : type ? <>
        <label className="grid gap-1">Servis / konum adı<input name={`${prefix}locationLabel`} defaultValue={row.locationLabel} required maxLength={200} className={field} /></label>
        <label className="grid gap-1">Adres<input name={`${prefix}locationAddress`} defaultValue={row.locationAddress} maxLength={1000} className={field} /></label></> : null}
  </>;
}
function MachineFields({ options, prefix, row }: { options: Options; prefix: string; row: Row }) {
  const status = row.technicalStatus ? Object.entries(technicalLabels).filter(([key]) => key !== "RETIRED").find(([key, label]) => row.technicalStatus === key || row.technicalStatus === label)?.[0] ?? "" : "WORKING";
  return <fieldset className="grid min-w-0 gap-3 border-b py-4 sm:grid-cols-2">
    {[["assetCode", "Makine kodu (boşsa otomatik)"], ["name", "Makine adı / tipi"], ["brand", "Marka"], ["model", "Model"], ["serialNumber", "Seri numarası"]].map(([key, label]) => <label key={key} className="grid gap-1">{label}<input name={prefix + key} defaultValue={row[key]} required={["name", "brand", "model"].includes(key)} maxLength={150} className={field} /></label>)}
    <label className="grid gap-1">Teknik durum<select name={prefix + "technicalStatus"} defaultValue={status} required className={field}><option value="">Durum seçin</option>{Object.entries(technicalLabels).filter(([key]) => key !== "RETIRED").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <LocationFields options={options} prefix={prefix} row={row} />
    {[["purchaseDate", "Satın alma tarihi"], ["warrantyUntil", "Garanti bitiş tarihi"], ["commissionedAt", "Devreye alma tarihi"]].map(([key, label]) => <label key={key} className="grid gap-1">{label}<input type="date" name={prefix + key} className={field} /></label>)}
    <label className="grid gap-1">Teknik özellikler<textarea name={prefix + "specifications"} maxLength={4000} className="rounded-md border p-2" /></label>
    <label className="grid gap-1">Açıklama<textarea name={prefix + "notes"} defaultValue={row.notes} maxLength={4000} className="rounded-md border p-2" /></label>
  </fieldset>;
}
function readLocation(form: FormData, prefix = "") {
  const get = (name: string) => String(form.get(prefix + name) ?? "");
  const type = get("locationType");
  return { type, ...(type === "HOTEL" ? { branchId: get("branchId") } : type === "WAREHOUSE" ? { warehouseId: get("warehouseId") } : { label: get("locationLabel"), address: get("locationAddress") }) };
}
export function MachineCreateForm({ options }: { options: Options }) {
  const [rows, setRows] = useState<Row[]>([{}]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function save(form: FormData) {
    const values = rows.map((_, index) => {
      const prefix = `${index}.`;
      const value: Record<string, unknown> = { location: readLocation(form, prefix) };
      for (const name of ["assetCode", "name", "brand", "model", "serialNumber", "technicalStatus", "purchaseDate", "warrantyUntil", "commissionedAt", "specifications", "notes"]) {
        const text = String(form.get(prefix + name) ?? "").trim(); if (text) value[name] = text;
      }
      return value;
    });
    const parsed = machineSchema.array().min(1).max(100).safeParse(values);
    if (!parsed.success) { setMessage(`Satır ${Number(parsed.error.issues[0].path[0] ?? 0) + 1}: Zorunlu alanları, kodu, konumu ve tarihleri kontrol edin.`); return; }
    setBusy(true);
    try { const result = await saveMachine(parsed.data, true); setMessage(result.message); if (result.ok) { setRows([{}]); setRevision(value => value + 1); router.refresh(); } }
    catch { setMessage("Kayıt oluşturulamadı. Oturumunuzu ve bağlantınızı kontrol edin."); } finally { setBusy(false); }
  }
  return <section className="space-y-3 border-y py-4 text-sm">
    <h2 className="font-semibold">Makine Ekle / Toplu İçe Aktar</h2>
    <a className="inline-block underline" href="/warehouse/machines/export?template=1">CSV İçe Aktarım Şablonu</a>
    <form action={async form => { setBusy(true); try { const result = await previewMachineImport(form); setMessage(result.message); if (result.rows?.length) { setRows(result.rows); setRevision(value => value + 1); } } catch { setMessage("Dosya önizlenemedi."); } finally { setBusy(false); } }} className="flex flex-wrap items-end gap-2">
      <label>CSV / Excel dosyası<input type="file" name="file" accept=".csv,.xlsx" required className="block max-w-full border p-2" /></label><Button disabled={busy} variant="outline"><Upload className="size-4" />İçe Aktarımı Önizle</Button>
    </form>
    <form action={save} className="space-y-3"><fieldset disabled={busy} className="min-w-0">{rows.map((row, index) => <div key={`${revision}-${index}`}><h3 className="pt-3 font-semibold">Makine {index + 1}</h3><MachineFields options={options} row={row} prefix={`${index}.`} /></div>)}</fieldset>
      <Button disabled={busy}><Save className="size-4" />{busy ? "Kaydediliyor..." : rows.length > 1 ? "Onayla ve Makineleri Kaydet" : "Makineyi Kaydet"}</Button></form>
    {message && <p role="status">{message}</p>}
  </section>;
}
export function MachineCommandForm({ machine, options }: { machine: { id: string; version: number; name: string; brand: string; model: string; serialNumber: string | null; notes: string | null; technicalStatus: string; currentLocationLabel: string; currentLocationType: string; openTransfer: boolean }; options: Options }) {
  const [command, setCommand] = useState(machine.openTransfer ? "DELIVER" : "START");
  const [defaultTime] = useState(() => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 19));
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false); const router = useRouter();
  async function submit(form: FormData) {
    const occurredAt = turkishServiceTime(String(form.get("occurredAt")));
    if (!occurredAt) { setMessage("Geçerli işlem tarihi ve saati girin."); return; }
    const value = { machineId: machine.id, version: machine.version, command, reason: String(form.get("reason")), occurredAt,
      ...(command === "START" ? { location: readLocation(form), transferReason: form.get("transferReason") } : command === "STATUS" ? { technicalStatus: form.get("technicalStatus") } : command === "EDIT" ? Object.fromEntries(["name", "brand", "model", "serialNumber", "notes"].map(key => [key, String(form.get(key) ?? "")])) : {}) };
    const parsed = commandSchema.safeParse(value); if (!parsed.success) { setMessage("Alanları, tarih ve gerekçeyi kontrol edin."); return; }
    if (command === "STATUS" && parsed.data.technicalStatus === "RETIRED" && !window.confirm("Makineyi envanterden çıkarmak istediğinize emin misiniz? Geçmişi korunur.")) return;
    setBusy(true); try { const result = await saveMachine(parsed.data, false); setMessage(result.message); if (result.ok) router.refresh(); } catch { setMessage("İşlem yapılamadı. Oturumunuzu kontrol edin."); } finally { setBusy(false); }
  }
  return <form onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); startTransition(() => { void submit(form); }); }} className="grid gap-3 border-y py-4 text-sm sm:grid-cols-2">
    <p className="font-semibold sm:col-span-2">Mevcut konum: {locationLabels[machine.currentLocationType as keyof typeof locationLabels]} · {machine.currentLocationLabel}</p>
    <label className="grid gap-1">İşlem<select value={command} onChange={event => setCommand(event.target.value)} className={field}>{(machine.openTransfer ? [["DELIVER", "Teslim Edildi"], ["CANCEL", "Transferi İptal Et"]] : [["START", "Transfer Et"], ["STATUS", "Durum Güncelle"], ["EDIT", "Bilgileri Düzenle"]]).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label className="grid gap-1">İşlem tarihi ve saati (Türkiye)<input type="datetime-local" name="occurredAt" required step="1" defaultValue={defaultTime} className={field} /></label>
    {command === "START" && <><LocationFields options={options} /><label className="grid gap-1">Transfer nedeni<select name="transferReason" className={field}>{Object.entries(transferReasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></>}
    {command === "STATUS" && <label className="grid gap-1">Teknik durum<select name="technicalStatus" defaultValue={machine.technicalStatus} className={field}>{Object.entries(technicalLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
    {command === "EDIT" && ["name", "brand", "model", "serialNumber", "notes"].map((key, index) => <label className="grid gap-1" key={key}>{["Makine adı", "Marka", "Model", "Seri numarası", "Açıklama"][index]}<input name={key} defaultValue={String(machine[key as keyof typeof machine] ?? "")} required={index < 3} className={field} /></label>)}
    <label className="grid gap-1 sm:col-span-2">Gerekçe / açıklama<textarea name="reason" minLength={3} maxLength={1000} required className="rounded-md border p-2" /></label>
    <Button disabled={busy}><Save className="size-4" />{busy ? "Kaydediliyor..." : "İşlemi Kaydet"}</Button>{message && <p role="status" className="sm:col-span-2">{message}</p>}
  </form>;
}
