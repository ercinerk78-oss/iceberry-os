import type { Prisma } from "@prisma/client";

export async function revokeUserSessions(tx: Prisma.TransactionClient, userId: string, actorId: string) {
  await tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  await tx.auditLog.create({
    data: {
      userId: actorId, action: "SESSIONS_REVOKED", entityType: "User", entityId: userId,
      description: "Kullanıcının tüm cihazlardaki oturumları yönetici tarafından kapatıldı.",
    },
  });
}
