import assert from "node:assert/strict";
import test from "node:test";

import { activeNavigationGroupId, isNavigationItemActive, navigationGroups, visibleNavigationForRole } from "@/lib/navigation";

test("lead reports belong to franchise without changing route or permissions", () => {
  assert.equal(navigationGroups.some(group => group.id === "reports"), false);
  const reports = navigationGroups.find(group => group.id === "franchise")!.children.find(item => item.id === "reports")!;
  assert.equal(reports.href, "/reports");
  assert.equal(reports.key, "navigation.leadReports");
  assert.equal(activeNavigationGroupId(navigationGroups, "/reports"), "franchise");
  assert.equal(visibleNavigationForRole("GENERAL_MANAGER", []).groups.flatMap(g => g.children).some(i => i.id === "reports"), false);
  assert.equal(visibleNavigationForRole("GENERAL_MANAGER").groups.find(g => g.id === "franchise")?.children.some(i => i.id === "reports"), true);
});

test("navigation IDs are unique and only the deliberate central approval shortcut repeats", () => {
  const items = navigationGroups.flatMap(group => group.children);
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  const duplicates = [...new Set(items.map(item => item.href))].filter(href => items.filter(item => item.href === href).length > 1);
  assert.deepEqual(duplicates, ["/orders/admin"]);
  assert.equal(items.filter(item => item.href === "/orders/admin").length, 2);
  for (const group of navigationGroups) assert.equal(new Set(group.children.map(item => item.href)).size, group.children.length);
});

test("procurement approval shortcut reuses the warehouse route and its permission", () => {
  const shortcut = navigationGroups.find(group => group.id === "procurement")!.children.find(item => item.id === "procurementOrderAdmin")!;
  const original = navigationGroups.find(group => group.id === "warehouseLogistics")!.children.find(item => item.id === "orderAdmin")!;
  assert.equal(shortcut.href, original.href);
  assert.equal(shortcut.key, original.key);
  assert.equal(shortcut.permission, "order_admin");
  const accounting = visibleNavigationForRole("MUHASEBE");
  assert.equal(accounting.groups.find(group => group.id === "procurement")!.children.some(item => item.id === shortcut.id), true);
  const limited = visibleNavigationForRole("MUHASEBE", ["procurement", "invoice"]);
  assert.equal(limited.groups.flatMap(group => group.children).some(item => item.href === shortcut.href), false);
});

test("warehouse logistics follows the requested operational menu order", () => {
  const group = navigationGroups.find((group) => group.id === "warehouseLogistics");
  assert.deepEqual(group?.children.map((item) => item.id), [
    "orders", "orderAdmin", "warehousePurchaseRequests", "goodsReceipts",
    "machines", "counts", "stock", "stockCountComparison", "warehouseOrders",
    "shipments", "barcodes", "lots", "productMappings", "movements", "compliance", "profitability", "warehouseProductMargins",
  ]);
});

test("procurement follows the requested purchasing menu order", () => {
  const group = navigationGroups.find(group => group.id === "procurement");
  assert.deepEqual(group?.children.map(item => item.id), [
    "procurementOrderAdmin", "purchaseRequests", "purchaseOrders", "purchaseSuppliers", "procurement", "purchaseReports", "procurementProductMargins",
  ]);
});

test("product margin analysis appears below purchasing reports and warehouse profitability", () => {
  const purchasing = navigationGroups.find(group => group.id === "procurement")!.children;
  const warehouse = navigationGroups.find(group => group.id === "warehouseLogistics")!.children;
  const purchaseIndex = purchasing.findIndex(item => item.id === "purchaseReports");
  const warehouseIndex = warehouse.findIndex(item => item.id === "profitability");
  assert.equal(purchasing[purchaseIndex + 1].id, "procurementProductMargins");
  assert.equal(warehouse[warehouseIndex + 1].id, "warehouseProductMargins");
  assert.equal(purchasing[purchaseIndex + 1].permission, "procurement");
  assert.equal(warehouse[warehouseIndex + 1].permission, "warehouse");
  const onlyPurchasing = visibleNavigationForRole("GENERAL_MANAGER", ["procurement"]);
  assert.equal(onlyPurchasing.groups.flatMap(group => group.children).some(item => item.id === "procurementProductMargins"), true);
  assert.equal(onlyPurchasing.groups.flatMap(group => group.children).some(item => item.id === "warehouseProductMargins"), false);
});

test("academy follows warehouse logistics and precedes documents", () => {
  const groups = navigationGroups.map((group) => group.id);
  const academyIndex = groups.indexOf("academy");
  assert.equal(groups[academyIndex - 1], "warehouseLogistics");
  assert.equal(groups[academyIndex + 1], "documents");
});

test("warehouse and order parent routes do not shadow child routes", () => {
  assert.equal(isNavigationItemActive("/warehouse", "/warehouse/stock", "/warehouse/stock"), false);
  assert.equal(isNavigationItemActive("/orders", "/orders/admin", "/orders/admin"), false);
  assert.equal(isNavigationItemActive("/settings", "/settings/users", "/settings/users"), false);
  assert.equal(isNavigationItemActive("/warehouse/stock", "/warehouse/stock", "/warehouse/stock"), true);
});

test("role based navigation hides empty or unauthorized groups", () => {
  const warehouse = visibleNavigationForRole("WAREHOUSE_MANAGER");
  assert.equal(warehouse.groups.some((group) => group.id === "system"), false);
  assert.equal(warehouse.groups.some((group) => group.id === "warehouseLogistics"), true);

  const training = visibleNavigationForRole("TRAINING_DEPARTMENT");
  assert.equal(training.groups.some((group) => group.id === "academy"), true);
  assert.equal(training.groups.some((group) => group.id === "warehouseLogistics"), false);

  const architecture = visibleNavigationForRole("ARCHITECTURE_PROJECT_IMPLEMENTATION");
  assert.equal(architecture.groups.some((group) => group.id === "opening"), true);
  assert.equal(architecture.groups.some((group) => group.id === "branch"), true);
  assert.equal(architecture.groups.some((group) => group.id === "warehouseLogistics"), false);
});

test("individual orders access adds only the orders menu to warehouse staff", () => {
  const before = visibleNavigationForRole("WAREHOUSE_MANAGER");
  const after = visibleNavigationForRole("WAREHOUSE_MANAGER", ["orders"]);
  const routes = (navigation: typeof before) => navigation.groups.flatMap((group) => group.children.map((item) => item.href));
  const added = routes(after).filter((route) => !routes(before).includes(route));
  assert.deepEqual(added, ["/orders"]);
  assert.equal(routes(after).includes("/finance"), false);
  assert.equal(routes(after).includes("/settings/users"), false);
  assert.equal(routes(visibleNavigationForRole("BRANCH_MANAGER", ["orders"])).includes("/orders"), false);
});
