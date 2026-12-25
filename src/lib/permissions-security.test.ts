import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { hasPermission, normalizePermissions, USER_ROLES, ROLE_PERMISSIONS } from "./permissions";

test("explicit permissions revoke defaults, including an empty selection", () => {
  assert.equal(hasPermission("GENERAL_MANAGER", "finance", ["dashboard"]), false);
  assert.equal(hasPermission("GENERAL_MANAGER", "users", []), false);
  assert.equal(hasPermission("WAREHOUSE_MANAGER", "warehouse", []), false);
  assert.equal(hasPermission("WAREHOUSE_MANAGER", "orders", ["orders"]), true);
});

test("legacy roles without overrides retain their existing defaults", () => {
  for (const role of USER_ROLES) {
    for (const permission of ROLE_PERMISSIONS[role]) {
      const allowed = permission !== "dashboard" || role === "GENERAL_MANAGER";
      assert.equal(hasPermission(role, permission), allowed, `${role}:${permission}`);
      assert.equal(hasPermission(role, permission, null), allowed);
    }
  }
});

test("branch restrictions cannot be bypassed with custom permissions", () => {
  for (const role of ["BRANCH_OWNER", "BRANCH_MANAGER"]) {
    assert.equal(hasPermission(role, "finance", ["finance"]), false);
    assert.equal(hasPermission(role, "operations", ["operations"]), true);
  }
  assert.deepEqual(normalizePermissions(["finance", "invalid", "finance", 1]), ["finance"]);
  assert.equal(hasPermission("UNKNOWN", "users"), false);
});

test("request guard does not restore explicitly revoked defaults", () => {
  const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
  assert.ok(source.includes("if (permissions == null) return defaults.includes(permission)"));
  assert.ok(source.includes("return permissions.includes(permission)"));
  assert.ok(!source.includes("new Set([...defaults, ...permissions])"));
});
