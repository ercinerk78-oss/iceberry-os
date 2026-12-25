import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dashboardHref, dashboardStockProducts, filterHealthRanking, lowStockRow, matchesMachineTechnicalGroup, reportDrilldownWhere } from "./dashboard-drilldown";
import { ManagerSummaryCard } from "../components/manager-summary-card";

test("stock warning drilldown uses the same positive threshold and available-stock rule as its summary", () => {
  const products = [
    { id: "at", currency: "TRY", minimumStockLevel: 5, stocks: [{ availableQuantity: 5 }, { availableQuantity: 100 }] },
    { id: "below", currency: "TRY", minimumStockLevel: 5, stocks: [{ availableQuantity: -1 }] },
    { id: "disabled", currency: "TRY", minimumStockLevel: 0, stocks: [{ availableQuantity: 0 }] },
    { id: "no-stock", currency: "TRY", minimumStockLevel: 10, stocks: [] },
    { id: "eur", currency: "EUR", minimumStockLevel: 10, stocks: [{ availableQuantity: 2 }] },
  ];
  assert.deepEqual(dashboardStockProducts(products, "low", "TRY").map(row => row.id), ["at", "below"]);
  assert.deepEqual(dashboardStockProducts(products, "", "EUR").map(row => row.id), ["eur"]);
  assert.equal(dashboardStockProducts(products, "", "").length, 5);
  assert.equal(lowStockRow(products[0], products[0].stocks[1]), false);
  assert.equal(lowStockRow(products[0], products[0].stocks[0]), true);
});

test("machine group filters match both statuses without including working or unrelated machines", () => {
  const statuses = ["WORKING", "FAULTY", "IN_REPAIR", "OUT_OF_SERVICE", "RETIRED"];
  assert.deepEqual(statuses.filter(status => matchesMachineTechnicalGroup(status, "attention")), ["FAULTY", "IN_REPAIR"]);
  assert.deepEqual(statuses.filter(status => matchesMachineTechnicalGroup(status, "unavailable")), ["OUT_OF_SERVICE", "RETIRED"]);
  assert.equal(statuses.filter(status => matchesMachineTechnicalGroup(status)).length, 5);
});

test("health drilldown treats a zero score as calculated, never as missing", () => {
  const rows = [{ latestScore: 0 }, { latestScore: 68.64 }, { latestScore: null }];
  assert.equal(filterHealthRanking(rows, "scored").length, 2);
  assert.equal(filterHealthRanking(rows, "waiting").length, 1);
  assert.equal(filterHealthRanking(rows, "").length, 3);
});

test("report drilldown and summary share month boundaries and unique-lead relation filters", () => {
  const now = new Date("2027-01-01T09:00:00Z");
  const all = reportDrilldownWhere("2026-12", "all", now)!;
  assert.match(JSON.stringify(all), /2026-11-30T21:00:00.000Z/);
  assert.match(JSON.stringify(all), /2026-12-31T21:00:00.000Z/);
  assert.match(JSON.stringify(all), /INVALID_FORM/);
  assert.equal(all.appointments, undefined);
  assert.deepEqual(reportDrilldownWhere("2026-12", "appointments", now)!.appointments, { some: { status: { not: "CANCELLED" } } });
  assert.deepEqual(reportDrilldownWhere("2026-12", "completed", now)!.appointments, { some: { status: "COMPLETED" } });
  assert.equal(reportDrilldownWhere("2026-13", "all"), null);
  assert.equal(reportDrilldownWhere("wrong", "all"), null);
  assert.equal(reportDrilldownWhere("2026-12", "wrong"), null);
});

test("summary card renders separate accessible links rather than nested anchors", () => {
  const html = renderToStaticMarkup(createElement(ManagerSummaryCard, {
    link: { id: "stock", title: "Stok", href: "/warehouse/stock" },
    summary: { period: "Güncel", metrics: [{ label: "Minimum eşikte / altında", value: "1", href: "/warehouse/stock?filter=low#stock-list" }] },
  }));
  assert.match(html, /<article/);
  assert.match(html, /href="\/warehouse\/stock\?filter=low#stock-list"/);
  assert.match(html, /aria-label="Stok: Minimum eşikte \/ altında \(1\)"/);
  assert.equal((html.match(/<a\b/g) ?? []).length, 2);
  assert.doesNotMatch(html, /<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<a\b/);
});

test("dashboard URLs preserve month, currency and selected filter without changing routes", () => {
  assert.equal(dashboardHref("/branch-revenues", { year: 2026, month: 11, filter: "entered", currency: "TRY", all: "1" }, "revenue-list"), "/branch-revenues?year=2026&month=11&filter=entered&currency=TRY&all=1#revenue-list");
});

test("target pages consume their drilldown parameters and retain existing authorization", () => {
  const stock = readFileSync("src/app/warehouse/stock/page.tsx", "utf8");
  assert.match(stock, /requirePermission\("warehouse"\)/);
  assert.match(stock, /dashboardStockProducts\(products, filter, currency\)/);
  assert.match(stock, /product.stocks.filter\(stock => lowStockRow\(product, stock\)\)/);
  const purchases = readFileSync("src/app/procurement/orders/page.tsx", "utf8");
  assert.match(purchases, /status: params.status/);
  assert.match(purchases, /currency: params.currency/);
  const reports = readFileSync("src/app/reports/page.tsx", "utf8");
  assert.match(reports, /requirePermission\("reports"\)/);
  assert.match(reports, /where: drilldownWhere/);
  assert.match(reports, /drilldownWhere && canReadLeadDetails \? await prisma.lead.findMany/);
  const machineExport = readFileSync("src/app/warehouse/machines/export/route.ts", "utf8");
  assert.match(machineExport, /matchesMachineTechnicalGroup/);
});
