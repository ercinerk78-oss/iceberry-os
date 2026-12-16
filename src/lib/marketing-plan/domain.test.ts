import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { marketingEntrySchema, canEditMarketingPlan } from "./domain";
import { navigationGroups, activeNavigationGroupId } from "@/lib/navigation";
import { routePermission } from "@/lib/permissions";

const sample = { year: 2027, month: 2, kind: "EVENT", date: "2027-02-14", title: "Sevgililer Günü", category: "Özel gün", featuredProduct: "Waffle", campaignIdea: "Paylaşım menüsü", notes: "Şube içi iletişim", season: "", priority: "HIGH" };
test("marketing calendar validates actual dates, same year/month and optimistic version", () => {
  assert.equal(marketingEntrySchema.safeParse(sample).success, true);
  for (const override of [{ date: "2027-02-30" }, { date: "2028-02-14" }, { month: 3 }, { month: 13 }, { title: "" }, { id: "existing" }, { priority: "unknown" }]) assert.equal(marketingEntrySchema.safeParse({ ...sample, ...override }).success, false);
  assert.equal(marketingEntrySchema.safeParse({ ...sample, id: "existing", version: 2 }).success, true);
  assert.equal(marketingEntrySchema.safeParse({ ...sample, kind: "MONTHLY", date: "" }).success, true);
  assert.equal(marketingEntrySchema.safeParse({ ...sample, kind: "MONTHLY" }).success, false);
});
test("marketing navigation and server authorization reuse operations without granting new roles", () => {
  assert.equal(routePermission("/marketing-plan"), "operations");
  assert.equal(activeNavigationGroupId(navigationGroups, "/marketing-plan"), "branch");
  assert.equal(canEditMarketingPlan("GENERAL_MANAGER"), true);
  assert.equal(canEditMarketingPlan("OPERATIONS_MANAGER"), true);
  for (const role of ["BRANCH_OWNER", "BRANCH_MANAGER", "WAREHOUSE_MANAGER", "FRANCHISE_MANAGER"]) assert.equal(canEditMarketingPlan(role), false);
  const action = readFileSync("src/app/marketing-plan/actions.ts", "utf8");
  assert.ok(action.indexOf('requirePermission("operations")') < action.indexOf("prisma.$transaction"));
  assert.match(action, /canEditMarketingPlan\(user.role\)/);
  assert.match(action, /where: \{ id, version \}/);
  assert.match(action, /changed.count !== 1/);
  assert.match(action, /tx.auditLog.create/);
});
test("migration contains 35 events and 12 monthly plans and cannot reset later edits", () => {
  const migration = readFileSync("prisma/migrations/20261216150000_marketing_plan/migration.sql", "utf8");
  assert.equal((migration.match(/'marketing-2027-event-/g) ?? []).length, 35);
  assert.equal((migration.match(/'marketing-2027-month-/g) ?? []).length, 12);
  assert.match(migration, /MarketingPlanEntry_date_check/);
  assert.match(migration, /CREATE UNIQUE INDEX/);
  assert.doesNotMatch(migration, /UPDATE |DELETE |TRUNCATE /);
  assert.match(migration, /Waffle Festivali/);
});
