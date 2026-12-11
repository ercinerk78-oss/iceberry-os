import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { userOrderPermissions } from "@/lib/order-access";
import { machineAccess, MachineError } from "./domain";
import { machineContext } from "./service";
import { alertConfigSchema, defaultMachineAlerts, machineAlertConditions } from "./alert-domain";

export function validMachineCron(authorization: string | null, secret = process.env.CRON_SECRET) {
  if (!secret || secret.length < 32 || !authorization) return false;
  const expected = Buffer.from(`Bearer ${secret}`), received = Buffer.from(authorization);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
export async function refreshMachineAlertsForUser(user: { id: string; role: string; permissions: readonly string[] }) {
  // Read the source snapshot after locking: concurrent refreshes cannot resolve newer alerts using an older snapshot.
  await prisma.$transaction(async db => {
    await db.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;
    const fresh = await db.user.findUnique({ where: { id: user.id }, include: { roleRecord: { select: { permissions: true } } } });
    const access = fresh ? machineAccess(fresh.role, userOrderPermissions({ ...fresh, rolePermissions: fresh.roleRecord?.permissions })) : null;
    if (!fresh?.isActive || fresh.archivedAt || !access?.view) {
      await db.notification.updateMany({ where: { userId: user.id, type: "MACHINE_ALERT", status: { not: "RESOLVED" } }, data: { status: "RESOLVED" } });
      return;
    }
    const branchIds = access.scoped ? (await db.branchUser.findMany({ where: { userId: user.id }, select: { branchId: true } })).map(b => b.branchId) : null;
    const config = await db.machineAlertConfig.findUnique({ where: { id: "default" } }) ?? defaultMachineAlerts;
    const machines = await db.machineAsset.findMany({ where: { technicalStatus: { not: "RETIRED" }, ...(branchIds ? { currentBranchId: { in: branchIds } } : {}) },
    include: { faults: { where: { status: { in: ["OPEN", "WAITING_FOR_SERVICE", "IN_REPAIR"] } } }, transfers: { where: { status: "IN_TRANSIT" } }, placements: { where: { endedAt: null } } } });
  const notifications = machines.flatMap(machine => machineAlertConditions(machine, config, branchIds).map(alert => ({
    id: createHash("sha256").update(`machine-alert:${user.id}:${alert.key}`).digest("hex"), userId: user.id, type: "MACHINE_ALERT", entityType: "MachineAsset", entityId: machine.id,
    dedupeKey: `machine:${user.id}:${alert.key}`, title: alert.title, message: alert.message,
  })));
    for (const item of notifications) {
      const previous = await db.notification.findUnique({ where: { dedupeKey: item.dedupeKey }, select: { status: true } });
      await db.notification.upsert({ where: { dedupeKey: item.dedupeKey }, create: item, update: { title: item.title, message: item.message, ...(previous?.status === "RESOLVED" ? { status: "UNREAD", readAt: null } : {}) } });
    }
    await db.notification.updateMany({ where: { userId: user.id, type: "MACHINE_ALERT", status: { not: "RESOLVED" }, id: { notIn: notifications.map(n => n.id) } }, data: { status: "RESOLVED" } });
  }, { timeout: 30000 });
}
export async function sweepMachineAlerts() {
  const users = await prisma.user.findMany({ where: { isActive: true, archivedAt: null }, include: { roleRecord: { select: { permissions: true } } } });
  for (const user of users) await refreshMachineAlertsForUser({ id: user.id, role: user.role, permissions: userOrderPermissions({ ...user, rolePermissions: user.roleRecord?.permissions }) });
  await prisma.notification.updateMany({ where: { type: "MACHINE_ALERT", status: { not: "RESOLVED" }, userId: { notIn: users.map(u => u.id) } }, data: { status: "RESOLVED" } });
  return users.length;
}
export async function updateMachineAlertConfig(raw: unknown) {
  const { user } = await machineContext(true);
  if (!["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(user.role)) throw new MachineError("Bildirim ayarları için yetkili merkez yöneticisi gerekli.");
  const input = alertConfigSchema.parse(raw);
  await prisma.$transaction(async db => {
    await db.machineAlertConfig.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });
    const changed = await db.machineAlertConfig.updateMany({ where: { id: "default", version: input.version }, data: { ...input, version: { increment: 1 } } });
    if (!changed.count) throw new MachineError("Bildirim ayarları değişti. Sayfayı yenileyin.");
    await db.auditLog.create({ data: { userId: user.id, action: "UPDATE", entityType: "MachineAlertConfig", entityId: "default", description: "Makine bildirim eşikleri güncellendi.", newValue: JSON.stringify(input) } });
  });
}
