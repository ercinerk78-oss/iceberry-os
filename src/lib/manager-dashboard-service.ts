import { prisma } from "./prisma";
import { activeCandidateWhere, activeLeadWhere } from "./active-records";
import { appointmentCardInclude } from "./appointment-card";
import { appointmentDayRange, todayInAppointmentTimeZone } from "./appointments";
import { hasPermission, type Permission } from "./permissions";
import { reportError } from "./error-reporting";
import { managerCandidateScores } from "./manager-dashboard";
import { loadManagerDashboardSummaries } from "./manager-dashboard-summaries";

export async function loadManagerDashboard(user: { role: string; permissions: Permission[] }, db = prisma, now = new Date()) {
  if (!hasPermission(user.role, "dashboard", user.permissions)) throw new Error("Kontrol paneli için Genel Müdür yetkisi gereklidir.");
  const today = todayInAppointmentTimeZone(now);
  const { start, end } = appointmentDayRange(today);
  const [appointments, candidateGroups, summaries] = await Promise.all([
    hasPermission(user.role, "appointments", user.permissions) ? db.leadAppointment.findMany({
      where: { appointmentDate: { gte: start, lt: end }, status: { not: "CANCELLED" }, OR: [{ lead: activeLeadWhere() }, { status: "COMPLETED" }] },
      include: appointmentCardInclude, orderBy: [{ appointmentDate: "asc" }, { id: "asc" }],
    }).catch(error => { reportError("MANAGER_DASHBOARD_APPOINTMENTS", error); return null; }) : null,
    hasPermission(user.role, "candidates", user.permissions) ? db.franchiseCandidate.groupBy({
      by: ["qualificationScore"], where: activeCandidateWhere(), _count: { _all: true },
    }).catch(error => { reportError("MANAGER_DASHBOARD_CANDIDATES", error); return null; }) : null,
    loadManagerDashboardSummaries(user, today, db, now),
  ]);
  return { today, appointments, candidates: candidateGroups === null ? null : managerCandidateScores(candidateGroups), summaries };
}
