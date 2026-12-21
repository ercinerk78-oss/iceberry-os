"use client";

import { useActionState, useState } from "react";
import { physicalHealthAction } from "@/app/operations/health/physical-actions";
import { Button } from "@/components/ui/button";

type AuditRow = { id: string; date: string; score: number | null; status: string; version: string; reportId: string | null; reportName: string };
const fieldClass = "mt-1 block h-10 w-full rounded-md border bg-white px-3 text-sm";
function ApproveAudit({ branchId, audit }: { branchId: string; audit: AuditRow }) {
  const [state, action, pending] = useActionState(physicalHealthAction, { message: "", success: false });
  return <form action={action}>
    <input type="hidden" name="branchId" value={branchId} /><input type="hidden" name="auditId" value={audit.id} /><input type="hidden" name="version" value={audit.version} /><input type="hidden" name="intent" value="approve" />
    <Button disabled={pending} variant="outline">{pending ? "Onaylanıyor…" : "Raporu ve Puanı Onayla"}</Button>
    {state.message ? <p role="status" className="mt-2 text-sm">{state.message}</p> : null}
  </form>;
}
export function HealthPhysicalFields({ documents, optional = false }: { documents: { id: string; originalFileName: string }[]; optional?: boolean }) {
  const [values, setValues] = useState({ reportDocumentId: "", auditDate: "", auditor: "", score: "", summary: "", critical: false, foodSafetyOpen: false });
  const change = (field: "reportDocumentId" | "auditDate" | "auditor" | "score" | "summary", value: string) => setValues(current => ({ ...current, [field]: value }));
  const choices = values.reportDocumentId && !documents.some(row => row.id === values.reportDocumentId)
    ? [...documents, { id: values.reportDocumentId, originalFileName: "Kaydedilen denetim raporu" }] : documents;
  return <fieldset className="grid gap-3 border-t pt-5 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 font-semibold">Fiziki Denetim Raporu</legend>
        <label className="min-w-0 text-sm">Denetim raporu<select name="reportDocumentId" required={!optional} className={fieldClass} value={values.reportDocumentId} onChange={event => change("reportDocumentId", event.target.value)}><option value="">Rapor seçin</option>{choices.map(row => <option key={row.id} value={row.id}>{row.originalFileName}</option>)}</select></label>
        <label className="text-sm">Denetim tarihi<input type="date" name="auditDate" required={!optional} value={values.auditDate} onChange={event => change("auditDate", event.target.value)} className={fieldClass} /></label>
        <label className="text-sm">Denetçi<input name="auditor" required={!optional} minLength={2} maxLength={150} value={values.auditor} onChange={event => change("auditor", event.target.value)} className={fieldClass} /></label>
        <label className="text-sm">Denetim puanı<input type="number" name="score" required={!optional} min={0} max={100} step="0.01" value={values.score} onChange={event => change("score", event.target.value)} className={fieldClass} /></label>
        <label className="text-sm sm:col-span-2">Açıklama<textarea name="summary" maxLength={4000} value={values.summary} onChange={event => change("summary", event.target.value)} className="mt-1 block min-h-20 w-full rounded-md border p-3" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="critical" checked={values.critical} onChange={event => setValues(current => ({ ...current, critical: event.target.checked }))} />Kritik uygunsuzluk var</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="foodSafetyOpen" checked={values.foodSafetyOpen} onChange={event => setValues(current => ({ ...current, foodSafetyOpen: event.target.checked }))} />Açık gıda güvenliği ihlali var</label>
      </fieldset>;
}

export function HealthPhysicalForm({ branchId, documents, audits, canApprove, historyOnly = false }: { branchId: string; documents: { id: string; originalFileName: string }[]; audits: AuditRow[]; canApprove: boolean; historyOnly?: boolean }) {
  const [state, action, pending] = useActionState(physicalHealthAction, { message: "", success: false });
  return <section className="space-y-4 border-t pt-5">
    <h2 className="text-lg font-semibold">{historyOnly ? "Kayıtlı Fiziki Denetimler" : "Fiziki Denetim Raporu"}</h2>
    {!historyOnly ? <form action={action} onReset={event => event.preventDefault()} className="space-y-3">
      <input type="hidden" name="branchId" value={branchId} />
      <fieldset disabled={pending}><HealthPhysicalFields documents={documents} /></fieldset>
      <Button disabled={pending || !documents.length}>{pending ? "Kaydediliyor…" : "Denetimi Onaya Hazırla"}</Button>
      {state.message ? <p role={state.success ? "status" : "alert"} className={`rounded-md border p-3 text-sm ${state.success ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-900"}`}>{state.message}</p> : null}
    </form> : null}
    <ul className="divide-y">{audits.map(audit => <li key={audit.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0 break-words text-sm"><p className="font-medium">{audit.reportId ? <a href={`/api/documents/${audit.reportId}`} target="_blank" rel="noopener noreferrer" className="underline">{audit.reportName}</a> : audit.reportName}</p><p>{new Date(audit.date).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })} · {audit.score ?? "Puan yok"} / 100 · {audit.status === "APPROVED" ? "Onaylandı" : audit.status === "DRAFT" ? "Onay bekliyor" : "İncelemede"}</p></div>{canApprove && audit.status === "DRAFT" ? <ApproveAudit branchId={branchId} audit={audit} /> : null}</li>)}</ul>
  </section>;
}
