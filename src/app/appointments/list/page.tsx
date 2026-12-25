import { reportError } from "@/lib/error-reporting";
import { CalendarClock, RotateCcw, XCircle } from "lucide-react";
import type { Prisma } from "@prisma/client";

import { AppShell } from "@/components/app-shell";
import { AppointmentCard } from "@/components/appointments/appointment-card";
import { requirePermission } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { activeLeadWhere } from "@/lib/active-records";
import {
  appointmentDayRange,
  todayInAppointmentTimeZone,
} from "@/lib/appointments";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const APPOINTMENT_LIST_LIMIT = 500;

type Params = {
  lead?: string;
};

export default async function AppointmentListPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePermission("appointments");
  const params = await searchParams;
  const today = todayInAppointmentTimeZone();
  const { start: startOfDay, end: endOfDay } = appointmentDayRange(today);
  const where: Prisma.LeadAppointmentWhereInput = { status: { not: "CANCELLED" } };

  if (params.lead) where.leadId = params.lead;
  where.lead = activeLeadWhere();

  const appointments = await prisma.leadAppointment.findMany({
    where,
    include: { lead: { select: { id: true, fullName: true, city: true, phone: true, email: true, source: true, description: true, investmentBudget: true, requestedConcept: true, leadCategory: true } } },
    orderBy: { appointmentDate: "asc" },
    take: APPOINTMENT_LIST_LIMIT,
  }).catch((error) => {
    reportError("APPOINTMENTS_LIST_FALLBACK", error);
    return [];
  });

  const activeAppointments = appointments.filter((item) => item.status === "SCHEDULED");
  const groups = [
    {
      title: "Bugünkü Randevular",
      icon: CalendarClock,
      items: activeAppointments.filter((item) => item.appointmentDate >= startOfDay && item.appointmentDate < endOfDay),
    },
    {
      title: "Yaklaşan Randevular",
      icon: CalendarClock,
      items: activeAppointments.filter((item) => item.appointmentDate >= endOfDay),
    },
    {
      title: "Geciken Randevular",
      icon: XCircle,
      items: activeAppointments.filter((item) => item.appointmentDate < startOfDay),
    },
    {
      title: "Ertelenen Randevular",
      icon: RotateCcw,
      items: appointments.filter((item) => item.status === "RESCHEDULED"),
    },
  ];

  return (
    <AppShell activeHref="/appointments/list" eyebrow="Satış görüşme takibi" title="Randevular">
      <div className="grid gap-4 xl:grid-cols-2">
        {groups.map((group) => (
          <section key={group.title} className="rounded-lg border border-[#dfe4dc] bg-white p-4">
            <details open={group.title === "Bugünkü Randevular"}>
              <summary className="mb-4 flex cursor-pointer list-none items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-semibold">
                  <group.icon className="size-4" />
                  {group.title}
                </h2>
                <Badge variant="secondary">{group.items.length}</Badge>
              </summary>
              <div className="space-y-3">
                {group.items.map((appointment) => (
                  <AppointmentCard key={appointment.id} appointment={appointment} />
                ))}
                {!group.items.length ? (
                  <p className="py-8 text-center text-sm text-[#65705f]">Bu bölümde randevu yok.</p>
                ) : null}
              </div>
            </details>
          </section>
        ))}
      </div>
    </AppShell>
  );
}
