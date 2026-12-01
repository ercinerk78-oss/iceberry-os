"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { healthPreviewScope } from "@/lib/operations/health-v4-access";
import { healthPeriod } from "@/lib/operations/health-v4";
import { manualHealthSchema } from "@/lib/operations/health-v4-manual";
import { saveMonthlyHealthDraft } from "@/lib/operations/health-v4-draft";

export async function saveHealthDraftAction(_state: { message: string; version: string }, form: FormData) {
  const version = String(form.get("version") ?? "");
  const user = await requirePermission("operations");
  const branchId = String(form.get("branchId") ?? "");
  const month = String(form.get("month") ?? "");
  try {
    healthPeriod(month);
    const assigned = user.role === "FRANCHISE_MANAGER" ? await prisma.branchUser.findMany({ where: { userId: user.id }, select: { branchId: true } }) : [];
    const scope = healthPreviewScope(user.role, assigned.map(row => row.branchId));
    if (scope && !scope.includes(branchId)) return { message: "Bu şubeyi düzenleme yetkiniz yok.", version };
    const raw = String(form.get("inputs") ?? "");
    if (raw.length > 30_000) return { message: "Girilen veri çok uzun.", version };
    const parsed = manualHealthSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { message: "Eksik veya geçersiz alan var. Sayıları ve şikâyet doğrulamasını kontrol edin.", version };
    const saved = await prisma.$transaction(tx => saveMonthlyHealthDraft(tx, branchId, month, user.id, parsed.data, version), { timeout: 60_000 });
    revalidatePath("/operations/health");
    return { message: "İki aylık değerlendirme taslağı kaydedildi.", version: saved.updatedAt.toISOString() };
  } catch (error) {
    console.error("HEALTH_V4_DRAFT_SAVE_FAILED", { branchId, month, error: error instanceof Error ? error.name : "Unknown" });
    const message = error instanceof Error && /^(Bu değerlendirme kilitli|Kayıt başka bir işlemde|Gelecek ay|Geçerli bir değerlendirme)/.test(error.message) ? error.message : "Taslak kaydedilemedi. Veri bağlantısını ve gerekli veritabanı güncellemesini kontrol edin.";
    return { message, version };
  }
}
