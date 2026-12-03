"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/error-reporting";
import { revokeUserSessions } from "@/lib/session-revocation";

export async function revokeSessions(userId: string, _state: { success: boolean; message: string }, _formData: FormData) {
  void _state;
  void _formData;
  const actor = await requirePermission("users");
  try {
    if (!userId || userId.length > 128) return { success: false, message: "Kullanıcı bulunamadı." };
    await prisma.$transaction(tx => revokeUserSessions(tx, userId, actor.id));
  } catch (error) {
    const reference = reportError("SESSION_REVOCATION_FAILED", error);
    return { success: false, message: `Oturumlar kapatılamadı. Takip kodu: ${reference}` };
  }
  revalidatePath("/settings/users");
  return { success: true, message: "Tüm oturumlar kapatıldı. Kullanıcı yeniden giriş yapmalıdır." };
}
