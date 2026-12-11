"use client";
import Image from "next/image";
import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, Save, RefreshCw, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { machineAlertAction, machineFileAction, readMachineAlert, refreshMyMachineAlerts } from "@/app/warehouse/machines/actions";
import type { defaultMachineAlerts } from "@/lib/machines/alert-domain";

type Attachment = { id: string; originalName: string; mimeType: string; size: number };
export function MachineFiles({ files, machineId, faultId, manage }: { files: Attachment[]; machineId: string; faultId?: string; manage: boolean }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const router = useRouter();
  return <section className="space-y-3 py-3"><h4 className="font-semibold">Fotoğraf ve Belgeler</h4>
    <div className="flex flex-wrap gap-3">{files.map(file => <div key={file.id} className="w-48 max-w-full border-b pb-2 text-sm">{file.mimeType.startsWith("image/") && <Image src={`/api/machines/attachments/${file.id}?preview=1`} alt={file.originalName} width={192} height={128} unoptimized className="h-32 w-48 max-w-full object-contain" />}<a className="block break-words underline" href={`/api/machines/attachments/${file.id}`}>{file.originalName}</a><p>{(file.size / 1024).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} KB</p></div>)}</div>
    {!files.length && <p className="text-sm text-muted-foreground">Ekli dosya yok.</p>}
    {manage && <form onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); startTransition(async () => {
      setBusy(true); try { const result = await machineFileAction(form); setMessage(result.message); if (result.ok) router.refresh(); } catch { setMessage("Dosya yüklenemedi. Bağlantınızı kontrol edin."); } finally { setBusy(false); }
    }); }} className="flex flex-wrap items-end gap-2 text-sm"><input type="hidden" name="machineId" value={machineId} /><input type="hidden" name="faultId" value={faultId ?? ""} /><label className="grid gap-1">Fotoğraf / belge (PDF, JPG, PNG, WebP; dosya başına 10 MB)<input type="file" name="files" accept=".pdf,.jpg,.jpeg,.png,.webp" multiple required disabled={busy} className="max-w-full rounded-md border p-2" /></label><Button disabled={busy} variant="outline"><Upload className="size-4" />{busy ? "Yükleniyor..." : "Dosya Ekle"}</Button></form>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
export function MachineAlertSettings({ config }: { config: typeof defaultMachineAlerts }) {
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const router = useRouter();
  return <form action={async form => {
    setBusy(true); try { const result = await machineAlertAction({ version: config.version, ...Object.fromEntries(["faultDays", "transferHours", "serviceDays", "warrantyDays"].map(key => [key, Number(form.get(key))])) }); setMessage(result.message); if (result.ok) router.refresh(); } catch { setMessage("Bildirim ayarları kaydedilemedi."); } finally { setBusy(false); }
  }} className="grid gap-3 py-3 text-sm sm:grid-cols-2">{[["faultDays", "Açık arıza / bakım (gün)", 365], ["transferHours", "Bekleyen transfer (saat)", 720], ["serviceDays", "Serviste bekleme (gün)", 365], ["warrantyDays", "Garanti bitişine kalan (gün)", 365]].map(([key, label, max]) => <label key={key} className="grid gap-1">{label}<input name={String(key)} type="number" min={1} max={Number(max)} required defaultValue={config[key as keyof typeof config]} className="h-10 min-w-0 rounded-md border px-2" /></label>)}<Button disabled={busy}><Save className="size-4" />Eşikleri Kaydet</Button>{message && <p role="status">{message}</p>}</form>;
}
export function MachineAlertControls({ id }: { id?: string }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  return <span><Button variant="outline" size="sm" disabled={busy} onClick={() => startTransition(async () => { setBusy(true); try { if (id) await readMachineAlert(id); else await refreshMyMachineAlerts(); } catch { setMessage("Bildirim yenilenemedi."); } finally { setBusy(false); } })}>{id ? <Check className="size-4" /> : <RefreshCw className="size-4" />}{id ? "Okundu" : "Bildirimleri Yenile"}</Button>{message && <span role="status" className="text-sm">{message}</span>}</span>;
}
