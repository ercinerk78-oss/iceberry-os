import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, CalendarClock, ChartNoAxesCombined, ClipboardList, HeartPulse, Package, Settings2, Store, UsersRound } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { AppointmentCard } from "@/components/appointments/appointment-card";
import { DashboardRefresh } from "@/components/dashboard-refresh";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { hasPermission, homeForRole } from "@/lib/permissions";
import { loadManagerDashboard } from "@/lib/manager-dashboard-service";
import { managerDashboardLinks } from "@/lib/manager-dashboard";
import styles from "@/components/brand-shell.module.css";

export const dynamic = "force-dynamic";
const icons = { appointments: CalendarClock, candidates: UsersRound, reports: ChartNoAxesCombined, machines: Settings2, health: HeartPulse, revenues: Store, purchases: ClipboardList, stock: Package };

export default async function Home() {
  const user = await requireUser();
  if (!hasPermission(user.role, "dashboard", user.permissions)) redirect(homeForRole(user.role, user.permissions));
  const data = await loadManagerDashboard(user);
  const links = managerDashboardLinks.filter(link => hasPermission(user.role, link.permission, user.permissions));
  const number = new Intl.NumberFormat("tr-TR");
  const todayLabel = new Intl.DateTimeFormat("tr-TR", { dateStyle: "full", timeZone: "Europe/Istanbul" }).format(new Date(`${data.today}T12:00:00+03:00`));
  return <AppShell activeHref="/dashboard" eyebrow="Genel Müdür" title="Kontrol Paneli" action={<DashboardRefresh />}>
    <div className={`${styles.dashboard} min-w-0 space-y-8`}>
      {links.some(link => link.id === "appointments") ? <section aria-labelledby="dashboard-appointments" className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#dfe7ed] pb-4">
          <div><h2 id="dashboard-appointments" className="flex items-center gap-2 text-lg font-semibold"><CalendarClock className="size-5 text-[#0077ac]" />Randevular</h2><p className="mt-1 text-sm text-[#526371]">Bugünkü randevular · {todayLabel}{data.appointments ? ` · ${number.format(data.appointments.length)} randevu` : ""}</p></div>
          <Button asChild variant="outline" size="sm"><Link href="/appointments/list">Tüm Randevular<ArrowUpRight className="size-4" /></Link></Button>
        </div>
        {data.appointments === null ? <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Randevu verileri yüklenemedi. Yenileyip tekrar deneyin.</p> : data.appointments.length ? <div className="grid min-w-0 gap-4 xl:grid-cols-2">{data.appointments.map(appointment => <AppointmentCard key={appointment.id} appointment={appointment} />)}</div> : <p className="border-b py-6 text-sm text-[#526371]">Bugün için randevu bulunmuyor.</p>}
      </section> : null}
      {links.some(link => link.id === "candidates") ? <section aria-labelledby="dashboard-candidates">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#dfe7ed] pb-4"><h2 id="dashboard-candidates" className="flex flex-wrap items-center gap-2 text-lg font-semibold"><UsersRound className="size-5 text-[#0077ac]" />Franchise Adayları{data.candidates ? <span className="text-sm font-normal text-[#526371]">· {number.format(data.candidates.total)} aktif aday</span> : null}</h2><Link href="/candidates" className="inline-flex items-center gap-1 text-sm font-semibold text-[#0077ac]">Tüm Adaylar<ArrowUpRight className="size-4" /></Link></div>
        {data.candidates ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-5">{data.candidates.ranges.map(range => <Link key={range.label} href={range.href} className="rounded-lg border border-[#dfe7ed] bg-white p-4 transition hover:border-[#008fc9] focus-visible:outline-2 focus-visible:outline-[#008fc9]"><p className="text-sm font-semibold text-[#526371]">{range.label} puan</p><p className="mt-2 text-3xl font-semibold tabular-nums text-[#26333d]">{number.format(range.count)}</p></Link>)}<div className="rounded-lg border border-dashed border-[#dfe7ed] p-4"><p className="text-sm font-semibold text-[#526371]">Puansız</p><p className="mt-2 text-3xl font-semibold tabular-nums">{number.format(data.candidates.unscored)}</p></div></div> : <p role="alert" className="text-sm text-amber-900">Aday puanları yüklenemedi. Yenileyip tekrar deneyin.</p>}
      </section> : null}
      <section aria-label="Yönetim kısayolları" className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">{links.filter(link => link.id !== "appointments" && link.id !== "candidates").map(link => {
        const Icon = icons[link.id];
        return <Link key={link.id} href={link.href} className="group flex min-h-28 min-w-0 items-center gap-4 rounded-lg border border-[#dfe7ed] bg-white p-5 transition hover:border-[#008fc9] hover:shadow-sm focus-visible:outline-2 focus-visible:outline-[#008fc9]"><span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#eaf6fc] text-[#0077ac]"><Icon className="size-5" /></span><h2 className="min-w-0 flex-1 break-words text-base font-semibold">{link.title}</h2><ArrowUpRight className="size-4 shrink-0 text-[#6a7884] group-hover:text-[#0077ac]" /></Link>;
      })}</section>
    </div>
  </AppShell>;
}
