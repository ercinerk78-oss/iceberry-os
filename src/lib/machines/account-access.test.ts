import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { userOrderPermissions } from "@/lib/order-access";
import { machineAccess } from "./domain";
import { matchesSessionCredentials, sessionCredentialTag } from "@/lib/session-credentials";

test("machine management opt-in applies to one General Manager account without widening the shared role", () => {
  const basic = { role: "GENERAL_MANAGER" };
  const owner = userOrderPermissions({ ...basic, machineManagementAccess: true });
  const assistant = userOrderPermissions({ ...basic, machineManagementAccess: false });
  assert.equal(machineAccess(basic.role, owner).manage, true);
  assert.equal(machineAccess(basic.role, assistant).manage, false);
  assert.deepEqual(owner.filter(p => !["machines.view", "machines.manage"].includes(p)), assistant.filter(p => !["machines.view", "machines.manage"].includes(p)));
});
test("account machine flag cannot grant other roles or branch accounts machine management", () => {
  for (const role of ["OPERATIONS_MANAGER", "FRANCHISE_MANAGER", "MUHASEBE", "BRANCH_OWNER", "BRANCH_MANAGER"]) {
    const permissions = userOrderPermissions({ role, rolePermissions: [], machineManagementAccess: true });
    assert.deepEqual(permissions, []);
    assert.equal(machineAccess(role, permissions).manage, false);
  }
  assert.equal(userOrderPermissions({ role: "GENERAL_MANAGER", rolePermissions: [], machineManagementAccess: false }).length, 0);
});
test("machine permission changes invalidate previously signed session credentials", () => {
  const base = { id: "manager", role: "GENERAL_MANAGER", passwordHash: "test-only" };
  const old = { ...base, permissions: userOrderPermissions(base) };
  const changed = { ...base, permissions: userOrderPermissions({ ...base, machineManagementAccess: true }) };
  assert.equal(matchesSessionCredentials(sessionCredentialTag(old, "test-secret"), changed, "test-secret"), false);
});
test("account grant is admin-checked, targets active General Managers only, audits and revokes sessions", () => {
  const actions = readFileSync("src/app/settings/users/actions.ts", "utf8");
  const section = actions.slice(actions.indexOf("export async function updateMachineManagementAccess"), actions.indexOf("function userErrorMessage"));
  assert.ok(section.indexOf('requirePermission("users")') < section.indexOf("tx.user.updateMany"));
  assert.ok(section.includes('role: "GENERAL_MANAGER", isActive: true, archivedAt: null'));
  assert.ok(section.includes("machineManagementAccess: expected"));
  assert.ok(section.includes("sessionVersion: { increment: 1 }"));
  assert.ok(section.includes("MACHINE_ACCESS_CHANGED"));
  assert.ok(!section.includes("tx.role.update"));
  assert.ok(readFileSync("src/lib/auth.ts", "utf8").includes("machineManagementAccess: true"));
});
