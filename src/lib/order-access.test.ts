import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { createSessionToken, SESSION_COOKIE } from "./session-token";
import { canManageOrderShortages, userOrderPermissions } from "./order-access";
import { hasPermissionWithOverrides } from "./permissions";
import { visibleNavigationForRole } from "./navigation";

test("account-specific access grants shortages, but never order approval or invoicing", () => {
  const permissions = userOrderPermissions({ role: "WAREHOUSE_MANAGER", orderAccess: true, orderShortageAccess: true });
  assert.equal(canManageOrderShortages("WAREHOUSE_MANAGER", permissions), true);
  assert.equal(hasPermissionWithOverrides("WAREHOUSE_MANAGER", "order_admin", permissions), false);
  assert.equal(hasPermissionWithOverrides("WAREHOUSE_MANAGER", "invoice", permissions), false);
  assert.equal(hasPermissionWithOverrides("WAREHOUSE_MANAGER", "warehouse", permissions), true);
  assert.equal(hasPermissionWithOverrides("WAREHOUSE_MANAGER", "orders", permissions), true);
  const menu = visibleNavigationForRole("WAREHOUSE_MANAGER", permissions).groups.flatMap(group => group.children);
  assert.equal(menu.filter(item => item.href === "/orders/admin").length, 2);
});

test("limited account mode removes full approval even if its shared role contains it", () => {
  const permissions = userOrderPermissions({ role: "MUHASEBE", orderShortageAccess: true });
  assert.equal(canManageOrderShortages("MUHASEBE", permissions), true);
  assert.equal(hasPermissionWithOverrides("MUHASEBE", "order_admin", permissions), false);
  assert.equal(hasPermissionWithOverrides("MUHASEBE", "invoice", permissions), false);
  assert.equal(hasPermissionWithOverrides("MUHASEBE", "procurement", permissions), true);
});

test("unselected accounts and explicit role overrides retain their existing access", () => {
  for (const role of ["GENERAL_MANAGER", "OPERATIONS_MANAGER"]) {
    const permissions = userOrderPermissions({ role });
    assert.equal(permissions.includes("order_shortages"), false);
    assert.equal(canManageOrderShortages(role, permissions), true);
  }
  const warehouse = userOrderPermissions({ role: "WAREHOUSE_MANAGER" });
  assert.equal(canManageOrderShortages("WAREHOUSE_MANAGER", warehouse), false);
  const accounting = userOrderPermissions({ role: "MUHASEBE" });
  assert.equal(hasPermissionWithOverrides("MUHASEBE", "order_admin", accounting), true);
  assert.equal(hasPermissionWithOverrides("MUHASEBE", "invoice", accounting), true);
  assert.deepEqual(userOrderPermissions({ role: "GENERAL_MANAGER", rolePermissions: [] }), []);
  for (const role of ["BRANCH_OWNER", "BRANCH_MANAGER"]) {
    const permissions = userOrderPermissions({ role, orderShortageAccess: true, rolePermissions: ["order_shortages", "order_admin"] });
    assert.equal(canManageOrderShortages(role, permissions), false);
  }
});

test("request guard admits limited central pages but denies unrelated privileged routes", async () => {
  const original = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "order-access-test-only-secret";
  try {
    const permissions = userOrderPermissions({ role: "WAREHOUSE_MANAGER", orderShortageAccess: true });
    const token = await createSessionToken({ userId: "test", role: "WAREHOUSE_MANAGER", permissions, exp: Date.now() + 60_000 }, process.env.AUTH_SECRET);
    for (const pathname of ["/orders/admin", "/orders/admin/test-order"]) {
      const response = await proxy(new NextRequest(`https://example.test${pathname}`, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }));
      assert.equal(response.headers.get("x-middleware-next"), "1");
    }
    const response = await proxy(new NextRequest("https://example.test/settings/users", { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }));
    assert.equal(new URL(response.headers.get("location")!).pathname, "/unauthorized");
  } finally {
    if (original == null) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = original;
  }
});

test("shortage actions use the limited guard while approval, cancel and prices keep full server authorization", () => {
  const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  for (const file of ["../app/orders/admin/shortage-actions.ts", "../app/orders/admin/substitution-actions.ts"]) {
    assert.match(source(file), /await requireOrderShortagePermission\(\)/);
  }
  assert.match(source("../app/orders/actions.ts"), /requirePermission\(command === "invoice" \? "invoice" : command === "ship" \? "shipment_manage" : "order_admin"\)/);
  assert.match(source("../app/orders/admin/price-actions.ts"), /await requirePermission\("order_admin"\)/);
  assert.match(source("../components/orders/order-table.tsx"), /admin && canApprove && order.status === "SUBMITTED"/);
  assert.match(source("../app/orders/admin/[id]/page.tsx"), /\{canAdmin \? <OrderPriceEditor/);
  assert.match(source("../app/orders/admin/[id]/page.tsx"), /\{canAdmin \? <Card/);
  const migration = source("../../prisma/migrations/20261209100000_limited_order_shortage_access/migration.sql");
  assert.match(migration, /lower\("email"\) = 'ismail.hepsever@gmail.com'/);
  assert.match(migration, /"sessionVersion" = "sessionVersion" \+ 1/);
  assert.match(migration, /INSERT INTO "AuditLog"/);
  assert.doesNotMatch(migration, /DROP |DELETE FROM|UPDATE "Role"|FranchiseOrder|WarehouseStock/);
});
