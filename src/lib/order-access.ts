import { hasPermissionWithOverrides, normalizePermissions, type Permission } from "./permissions";

export function userOrderPermissions(user: {
  role: string;
  rolePermissions?: unknown;
  orderAccess?: boolean;
  orderShortageAccess?: boolean;
  machineManagementAccess?: boolean;
}): Permission[] {
  const branchUser = ["BRANCH_OWNER", "BRANCH_MANAGER"].includes(user.role);
  const limited = Boolean(user.orderShortageAccess && !branchUser);
  return normalizePermissions([
    ...normalizePermissions(user.rolePermissions, user.role),
    ...(user.orderAccess && !branchUser ? ["orders"] : []),
    ...(limited ? ["order_shortages"] : []),
    ...(user.role === "GENERAL_MANAGER" && user.machineManagementAccess ? ["machines.view", "machines.manage"] : []),
  ], user.role).filter(permission => !limited || !["order_admin", "invoice"].includes(permission));
}

export function canManageOrderShortages(role: string, permissions?: readonly Permission[] | null) {
  return hasPermissionWithOverrides(role, "order_admin", permissions)
    || hasPermissionWithOverrides(role, "order_shortages", permissions);
}

export function canApproveCentralOrders(role: string, permissions?: readonly Permission[] | null) {
  return ["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(role)
    && hasPermissionWithOverrides(role, "order_admin", permissions);
}
