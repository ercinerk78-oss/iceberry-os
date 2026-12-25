import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { managerCandidateScores, managerDashboardLinks } from "./manager-dashboard";
import { loadManagerDashboard } from "./manager-dashboard-service";
import { hasPermission, homeForRole, normalizePermissions, routePermission, USER_ROLES } from "./permissions";
import { visibleNavigationForRole } from "./navigation";
import { appointmentPhoneHref } from "./appointment-card";
import { createSessionToken, SESSION_COOKIE } from "./session-token";
import { proxy } from "../proxy";

test("dashboard is General Manager only even with explicit legacy dashboard permission", () => {
  for (const role of USER_ROLES) {
    assert.equal(hasPermission(role, "dashboard", ["dashboard"]), role === "GENERAL_MANAGER");
    assert.equal(Boolean(visibleNavigationForRole(role, ["dashboard"]).dashboard), role === "GENERAL_MANAGER");
    assert.equal(normalizePermissions(["dashboard"], role).includes("dashboard"), role === "GENERAL_MANAGER");
    const home = homeForRole(role);
    assert.equal(home === "/", role === "GENERAL_MANAGER");
    if (home !== "/unauthorized") assert.equal(hasPermission(role, routePermission(home)!), true);
  }
  assert.equal(homeForRole("OPERATIONS_MANAGER", ["procurement"]), "/procurement/orders");
  assert.equal(homeForRole("TRAINING_DEPARTMENT", ["academy.view"]), "/academy");
  assert.equal(homeForRole("ADVERTISING_OPERATIONS", ["openings", "locations.view"]), "/openings");
  assert.equal(homeForRole("GENERAL_MANAGER", []), "/unauthorized");
});

test("manager panel contains exactly the eight requested modules in order", () => {
  assert.deepEqual(managerDashboardLinks.map(link => link.id), ["appointments", "candidates", "reports", "machines", "health", "revenues", "purchases", "stock"]);
  for (const link of managerDashboardLinks) assert.equal(routePermission(link.href), link.permission);
});

test("candidate counts cover every active group and match existing score filters", () => {
  const summary = managerCandidateScores([
    { qualificationScore: 1, _count: { _all: 10 } }, { qualificationScore: 3, _count: { _all: 20 } },
    { qualificationScore: 4, _count: { _all: 30 } }, { qualificationScore: 5, _count: { _all: 40 } },
    { qualificationScore: 6, _count: { _all: 50 } }, { qualificationScore: 7, _count: { _all: 60 } },
    { qualificationScore: 8, _count: { _all: 300 } }, { qualificationScore: 10, _count: { _all: 100 } },
    { qualificationScore: null, _count: { _all: 9 } },
  ]);
  assert.equal(summary.total, 619);
  assert.equal(summary.unscored, 9);
  assert.deepEqual(summary.ranges.map(range => range.count), [30, 70, 110, 400]);
  assert.equal(summary.ranges[3].href, "/candidates?score=8-10");
});

test("dashboard loader denies unauthorized roles before queries and respects module revocations", async () => {
  let queries = 0;
  const db = {
    leadAppointment: { findMany: async () => { queries++; return []; } },
    franchiseCandidate: { groupBy: async () => { queries++; return []; } },
  } as unknown as Parameters<typeof loadManagerDashboard>[1];
  await assert.rejects(loadManagerDashboard({ role: "OPERATIONS_MANAGER", permissions: ["dashboard"] }, db), /Genel Müdür/);
  assert.equal(queries, 0);
  const empty = await loadManagerDashboard({ role: "GENERAL_MANAGER", permissions: ["dashboard"] }, db);
  assert.equal(empty.appointments, null);
  assert.equal(empty.candidates, null);
  assert.equal(queries, 0);
});

test("today is filtered in Istanbul before any row limit and active candidates are scoped", async () => {
  type AppointmentQuery = { where: { appointmentDate: { gte: Date; lt: Date }; status: { not: string }; OR: { status?: string }[] }; take?: number };
  let appointmentQuery = {} as AppointmentQuery;
  let candidateQuery = {} as { where: unknown };
  const db = {
    leadAppointment: { findMany: async (query: unknown) => { appointmentQuery = query as AppointmentQuery; return []; } },
    franchiseCandidate: { groupBy: async (query: unknown) => { candidateQuery = query as { where: unknown }; return [{ qualificationScore: 9, _count: { _all: 401 } }]; } },
  } as unknown as Parameters<typeof loadManagerDashboard>[1];
  const result = await loadManagerDashboard({ role: "GENERAL_MANAGER", permissions: ["dashboard", "appointments", "candidates"] }, db, new Date("2026-12-24T21:30:00Z"));
  assert.equal(result.today, "2026-12-25");
  assert.equal(appointmentQuery.where.appointmentDate.gte.toISOString(), "2026-12-24T21:00:00.000Z");
  assert.equal(appointmentQuery.where.appointmentDate.lt.toISOString(), "2026-12-25T21:00:00.000Z");
  assert.equal(appointmentQuery.where.status.not, "CANCELLED");
  assert.ok(appointmentQuery.where.OR.some(clause => clause.status === "COMPLETED"));
  assert.equal(appointmentQuery.take, undefined);
  assert.match(JSON.stringify(candidateQuery.where), /archivedAt/);
  assert.match(JSON.stringify(candidateQuery.where), /openingProjects/);
  assert.equal(result.candidates?.ranges[3].count, 401);
});

test("old summary queries are removed; dashboard reads data and reuses appointment actions", () => {
  const page = readFileSync("src/app/page.tsx", "utf8");
  const service = readFileSync("src/lib/manager-dashboard-service.ts", "utf8");
  assert.doesNotMatch(page, /leadRows|conceptDistribution|staffAppointments|DashboardMetricGrid/);
  assert.doesNotMatch(service, /\.(create|update|delete|upsert|executeRaw)/);
  assert.match(page, /if \(!hasPermission\(user.role, "dashboard", user.permissions\)\) redirect/);
  const card = readFileSync("src/components/appointments/appointment-card.tsx", "utf8");
  assert.match(card, /AppointmentCompleteDialog appointmentId=\{appointment.id\}/);
  assert.match(card, /changeLeadAppointmentStatusForm.bind/);
  assert.match(card, /rescheduleLeadAppointment.bind/);
  assert.equal(appointmentPhoneHref("+90 (532) 123 45 67"), "tel:+905321234567");
});

test("existing signed non-GM sessions are redirected away from root and dashboard without loops", async () => {
  const previous = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "isolated-manager-dashboard-test-secret";
  try {
    const token = await createSessionToken({ userId: "test-only", role: "OPERATIONS_MANAGER", permissions: ["dashboard", "operations"], exp: Date.now() + 60_000 }, process.env.AUTH_SECRET);
    for (const path of ["/", "/dashboard", "/login"]) {
      const response = await proxy(new NextRequest(`https://example.test${path}`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));
      assert.equal(response.status, 307);
      assert.equal(new URL(response.headers.get("location")!).pathname, "/operations/health");
    }
  } finally {
    if (previous === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previous;
  }
});
