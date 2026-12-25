import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadManagerDashboardSummaries, type DashboardSummary } from "./manager-dashboard-summaries";
import type { Permission } from "./permissions";

type Db = Parameters<typeof loadManagerDashboardSummaries>[2];
const user = (permissions: Permission[]) => ({ role: "GENERAL_MANAGER", permissions: ["dashboard" as const, ...permissions] });
const metric = (summary: DashboardSummary | null, label: string) => summary?.metrics.find(row => row.label === label);

test("dashboard summaries never query modules without permission, including legacy non-manager grants", async () => {
  const db = new Proxy({}, { get() { throw new Error("Unexpected database access"); } }) as Db;
  await assert.rejects(loadManagerDashboardSummaries({ role: "WAREHOUSE_MANAGER", permissions: ["dashboard", "warehouse"] }, "2026-12-25", db), /Genel Müdür/);
  const result = await loadManagerDashboardSummaries(user([]), "2026-12-25", db);
  assert.equal(Object.keys(result).length, 6);
  assert.ok(Object.values(result).every(value => value === null));
});

test("lead summary counts unique leads in the Istanbul month and excludes invalid and future forms", async () => {
  const queries: object[] = [];
  const db = { lead: { count: async (query: object) => { queries.push(query); return [10, 7, 4][queries.length - 1]; } } } as unknown as Db;
  const now = new Date("2026-12-24T21:30:00Z");
  const result = await loadManagerDashboardSummaries(user(["reports"]), "2026-12-25", db, now);
  assert.equal(metric(result.reports, "Gelen başvuru")?.value, "10");
  assert.equal(metric(result.reports, "Görüşülen lead")?.value, "4");
  assert.equal(metric(result.reports, "Görüşülen lead")?.href, "/reports?month=2026-12&segment=completed#report-leads");
  assert.match(JSON.stringify(queries[0]), /2026-11-30T21:00:00.000Z/);
  assert.match(JSON.stringify(queries[0]), /2026-12-31T21:00:00.000Z/);
  assert.match(JSON.stringify(queries[0]), /INVALID_FORM/);
  assert.match(JSON.stringify(queries[0]), /lte/);
  assert.match(JSON.stringify(queries[1]), /CANCELLED/);
  assert.match(JSON.stringify(queries[2]), /COMPLETED/);
});

test("machine summary accounts for all technical statuses", async () => {
  const db = { machineAsset: { groupBy: async () => [
    { technicalStatus: "WORKING", _count: { _all: 10 } },
    { technicalStatus: "FAULTY", _count: { _all: 2 } },
    { technicalStatus: "IN_REPAIR", _count: { _all: 3 } },
    { technicalStatus: "RETIRED", _count: { _all: 1 } },
  ] } } as unknown as Db;
  const result = await loadManagerDashboardSummaries(user(["machines.view"]), "2026-12-25", db);
  assert.equal(metric(result.machines, "Toplam makine")?.value, "16");
  assert.equal(metric(result.machines, "Arızalı / tamirde")?.value, "5");
  assert.equal(metric(result.machines, "Arızalı / tamirde")?.warning, true);
  assert.equal(metric(result.machines, "Arızalı / tamirde")?.href, "/warehouse/machines?technicalGroup=attention");
});

test("health summary uses latest revision and coverage rules, excludes hotels and labels test results", async () => {
  const updatedAt = new Date("2026-12-24T12:00:00Z");
  const snapshot = { branchId: "a", evaluationMonth: "2026-11", score: 70, coverage: 100, status: "TEST_DRAFT", revision: 1, updatedAt };
  let query = "";
  const db = {
    branch: { findMany: async () => [
      { id: "a", branchName: "Afyon", concept: "Cafe" },
      { id: "b", branchName: "Güzeloba", concept: "Cafe" },
      { id: "hotel", branchName: "Hotel", concept: "HOTEL" },
    ] },
    branchHealthScoreSnapshot: { findMany: async (input: object) => { query = JSON.stringify(input); return [
      snapshot, { ...snapshot, score: 80, revision: 2 }, { ...snapshot, branchId: "b", score: 95, coverage: 50 },
    ]; } },
  } as unknown as Db;
  const result = await loadManagerDashboardSummaries(user(["operations"]), "2026-12-25", db);
  assert.equal(metric(result.health, "Son puan ortalaması")?.value, "80 / 100");
  assert.equal(metric(result.health, "Puanı oluşan şube")?.value, "1");
  assert.equal(metric(result.health, "Veri / puan bekleyen")?.value, "1");
  assert.match(result.health!.period, /Test/);
  assert.equal(metric(result.health, "Veri / puan bekleyen")?.href, "/operations/health?month=2026-11&rankingFilter=waiting#health-ranking");
  assert.doesNotMatch(query, /"hotel"/);
});

test("revenues use the previous completed month including January rollover and never mix currencies", async () => {
  let query = "";
  const db = { branchRevenueRecord: { groupBy: async (input: object) => { query = JSON.stringify(input); return [
    { currency: "TRY", _count: { _all: 2 }, _sum: { grossRevenue: 500000, targetRevenue: 600000 } },
    { currency: "EUR", _count: { _all: 1 }, _sum: { grossRevenue: 1000, targetRevenue: null } },
  ]; } } } as unknown as Db;
  const result = await loadManagerDashboardSummaries(user(["branch_revenue"]), "2027-01-01", db);
  assert.match(query, /"year":2026,"month":12/);
  assert.doesNotMatch(query, /periodStart/);
  assert.match(query, /DRAFT/);
  assert.equal(metric(result.revenues, "Cirosu girilen şube")?.value, "3");
  assert.match(metric(result.revenues, "Toplam ciro · TRY")!.value, /500\.000/);
  assert.match(metric(result.revenues, "Toplam ciro · EUR")!.value, /1\.000/);
  assert.match(result.revenues!.period, /Aralık 2026/);
  assert.match(metric(result.revenues, "Toplam ciro · EUR")!.href!, /year=2026&month=12&filter=entered&all=1&currency=EUR/);
});

test("purchase summary excludes closed orders and separates total order amounts from remaining debts", async () => {
  let query = "";
  const db = { purchaseOrder: { groupBy: async (input: object) => { query = JSON.stringify(input); return [
    { status: "DRAFT", currency: "TRY", _count: { _all: 2 }, _sum: { grandTotal: 1200 } },
    { status: "PARTIALLY_RECEIVED", currency: "TRY", _count: { _all: 1 }, _sum: { grandTotal: 300 } },
    { status: "SENT", currency: "EUR", _count: { _all: 1 }, _sum: { grandTotal: 100 } },
  ]; } } } as unknown as Db;
  const result = await loadManagerDashboardSummaries(user(["procurement"]), "2026-12-25", db);
  assert.match(query, /notIn.*CLOSED.*CANCELLED.*RECEIVED/);
  assert.equal(metric(result.purchases, "Açık sipariş")?.value, "4");
  assert.equal(metric(result.purchases, "Kısmi teslimat")?.value, "1");
  assert.match(metric(result.purchases, "Sipariş toplamı · TRY")!.value, /1\.500/);
  assert.match(result.purchases!.note!, /Kalan borç/);
  assert.equal(metric(result.purchases, "Taslak")?.href, "/procurement/orders?status=DRAFT&all=1");
});

test("stock uses physical quantities for valuation and per-warehouse available stock for threshold warnings", async () => {
  const db = { product: { findMany: async () => [
    { minimumStockLevel: 5, currency: "TRY", purchasePrice: 10, salePrice: 20, stocks: [{ quantity: 10, availableQuantity: 5 }, { quantity: 20, availableQuantity: 0 }] },
    { minimumStockLevel: 0, currency: "EUR", purchasePrice: 0, salePrice: 3, stocks: [{ quantity: 2, availableQuantity: 2 }] },
  ] } } as unknown as Db;
  const result = await loadManagerDashboardSummaries(user(["warehouse"]), "2026-12-25", db);
  assert.equal(metric(result.stock, "Aktif ürün")?.value, "2");
  assert.equal(metric(result.stock, "Minimum eşikte / altında")?.value, "1");
  assert.match(metric(result.stock, "Alıştan değer · TRY")!.value, /300/);
  assert.match(metric(result.stock, "Satıştan değer · TRY")!.value, /600/);
  assert.match(metric(result.stock, "Satıştan değer · EUR")!.value, /6/);
  assert.match(result.stock!.note!, /1 stoklu üründe/);
  assert.equal(metric(result.stock, "Minimum eşikte / altında")?.href, "/warehouse/stock?filter=low#stock-list");
});

test("summary failures are isolated and never reported as a false zero", async () => {
  const db = {
    product: { findMany: async () => [] },
    machineAsset: { groupBy: async () => { throw new Error("test-only database unavailable"); } },
  } as unknown as Db;
  const result = await loadManagerDashboardSummaries(user(["warehouse", "machines.view"]), "2026-12-25", db);
  assert.equal(result.machines, null);
  assert.equal(metric(result.stock, "Aktif ürün")?.value, "0");
});

test("summary cards remain read-only, permission gated, branded and linked to existing routes", () => {
  const service = readFileSync("src/lib/manager-dashboard-summaries.ts", "utf8");
  assert.doesNotMatch(service, /\.(create\w*|update\w*|delete\w*|upsert|executeRaw)\s*\(/);
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.match(page, /data.summaries\[link.id\]/);
  const card = readFileSync("src/components/manager-summary-card.tsx", "utf8");
  assert.match(card, /summary.metrics.map/);
  assert.match(card, /href=\{link.href\}/);
  assert.match(card, /Özet yüklenemedi/);
});
