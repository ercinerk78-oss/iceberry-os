import Link from "next/link";
import { Button } from "@/components/ui/button";
import { appointmentPhoneHref } from "@/lib/appointment-card";
import { turkeyDateTime } from "@/lib/turkey-date-time";

export function ReportLeadDrilldown({ month, segment, leads, canOpenLead }: {
  month: string; segment: string; canOpenLead: boolean;
  leads: { id: string; fullName: string; phone: string; city: string | null; leadDate: Date }[] | null;
}) {
  return <section id="report-leads" aria-labelledby="report-leads-title" className="mb-5 min-w-0 scroll-mt-28 border-b pb-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 id="report-leads-title" className="text-lg font-semibold">Seçili Başvurular{leads ? ` · ${leads.length} kayıt` : ""}</h2><Link href="/reports" className="text-sm font-semibold underline">Filtreyi temizle</Link></div>
    <form className="mb-4 flex flex-wrap items-end gap-3">
      <label className="text-sm font-semibold">Başvuru dönemi<input type="month" name="month" required defaultValue={month} className="mt-1 block h-10 rounded-md border px-3" /></label>
      <label className="text-sm font-semibold">Başvuru sonucu<select name="segment" defaultValue={segment} className="mt-1 block h-10 rounded-md border bg-white px-3"><option value="all">Tüm başvurular</option><option value="appointments">Randevu alınan leadler</option><option value="completed">Görüşülen leadler</option></select></label>
      <Button>Filtrele</Button>
    </form>
    {leads === null ? <p role="alert" className="text-sm text-amber-900">Başvuru listesi yüklenemedi. Yenileyip tekrar deneyin.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-b">{["Ad Soyad", "Telefon", "Şehir", "Başvuru Tarihi"].map(title => <th key={title} className="p-3 font-semibold">{title}</th>)}</tr></thead><tbody>{leads.map(lead => <tr key={lead.id} className="border-b"><td className="p-3 font-medium">{canOpenLead ? <Link href={`/leads/${lead.id}`} className="underline underline-offset-4">{lead.fullName}</Link> : lead.fullName}</td><td className="p-3"><a href={appointmentPhoneHref(lead.phone)} className="underline underline-offset-4">{lead.phone}</a></td><td className="p-3">{lead.city || "—"}</td><td className="p-3">{turkeyDateTime(lead.leadDate)}</td></tr>)}</tbody></table>{!leads.length ? <p className="py-6 text-sm">Filtreye uygun başvuru bulunamadı.</p> : null}</div>}
  </section>;
}
