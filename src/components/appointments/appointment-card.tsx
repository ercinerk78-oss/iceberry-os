import Link from "next/link";
import { PhoneCall } from "lucide-react";
import { changeLeadAppointmentStatusForm, rescheduleLeadAppointment } from "@/app/appointments/actions";
import { AppointmentCompleteDialog } from "./appointment-complete-dialog";
import { AppointmentLeadEditDialog } from "./appointment-lead-edit-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { appointmentPhoneHref, type AppointmentCardRecord } from "@/lib/appointment-card";
import { appointmentStatusLabel, appointmentTypeLabel, formatAppointmentRange } from "@/lib/appointments";
import { leadCategoryLabel } from "@/lib/leads";

export function AppointmentCard({ appointment }: { appointment: AppointmentCardRecord }) {
  const completed = appointment.status === "COMPLETED";
  return <article className="min-w-0 rounded-lg border border-[#dfe7ed] bg-white p-4">
    <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap gap-2"><Badge>{appointmentStatusLabel(appointment.status)}</Badge><Badge variant="secondary">{appointmentTypeLabel(appointment.appointmentType)}</Badge><Badge variant="secondary">{leadCategoryLabel(appointment.lead.leadCategory)}</Badge></div>
        <p className="mt-3 break-words font-semibold">{appointment.title}</p>
        <p className="mt-1 font-medium">{appointment.lead.fullName}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#526371]">
          <a href={appointmentPhoneHref(appointment.lead.phone)} className="inline-flex items-center gap-1 font-semibold text-[#0077ac] hover:underline"><PhoneCall className="size-3.5" />{appointment.lead.phone}</a>
          <span>{appointment.lead.city}</span><span>{formatAppointmentRange(appointment.appointmentDate, appointment.endDateTime)}</span>
        </div>
        <p className="mt-2 text-sm text-[#526371]">Yatırım bütçesi: {appointment.lead.investmentBudget || "Belirtilmemiş"} · Konsept tercihi: {appointment.lead.requestedConcept || "Belirtilmemiş"}</p>
        {appointment.location ? <p className="mt-1 text-sm text-[#526371]">Lokasyon: {appointment.location}</p> : null}
        {appointment.meetingLink ? <Link href={appointment.meetingLink} target="_blank" className="mt-1 inline-block text-sm font-medium text-[#0077ac] underline">Online görüşme linki</Link> : null}
        {appointment.notes ? <p className="mt-2 whitespace-pre-wrap break-words text-sm text-[#526371]">{appointment.notes}</p> : null}
      </div>
      <div className="grid min-w-0 gap-2 xl:max-w-[240px]">
        <AppointmentLeadEditDialog lead={appointment.lead} />
        <Button asChild size="sm" variant="outline"><a href={appointmentPhoneHref(appointment.lead.phone)}><PhoneCall className="size-4" />Ara</a></Button>
        {!completed ? <>
          <AppointmentCompleteDialog appointmentId={appointment.id} />
          <form action={changeLeadAppointmentStatusForm.bind(null, appointment.id, "NO_SHOW")} className="flex min-w-0 flex-wrap gap-2"><input name="reason" placeholder="Ulaşılamadı nedeni" aria-label="Ulaşılamadı nedeni" className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-sm" /><Button size="sm" variant="outline">Ulaşılamadı</Button></form>
          <form action={changeLeadAppointmentStatusForm.bind(null, appointment.id, "CANCELLED")} className="flex min-w-0 flex-wrap gap-2"><input name="reason" placeholder="İptal nedeni" aria-label="İptal nedeni" className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-sm" /><Button size="sm" variant="outline">İptal Et</Button></form>
        </> : null}
      </div>
    </div>
    {!completed ? <details className="mt-3 border-t pt-3"><summary className="cursor-pointer text-sm font-medium">Erteleme</summary><form action={rescheduleLeadAppointment.bind(null, appointment.id)} className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2"><label className="text-sm">Yeni tarih<input name="appointmentDate" required type="date" className="mt-1 h-10 w-full min-w-0 rounded-lg border px-3 text-sm" /></label><label className="text-sm">Saat<input name="appointmentTime" required type="time" className="mt-1 h-10 w-full min-w-0 rounded-lg border px-3 text-sm" /></label><input name="rescheduleReason" placeholder="Erteleme nedeni" aria-label="Erteleme nedeni" className="h-10 min-w-0 rounded-lg border px-3 text-sm" /><Button size="sm" variant="outline">Yeni Tarihe Ertele</Button></form></details> : null}
  </article>;
}
