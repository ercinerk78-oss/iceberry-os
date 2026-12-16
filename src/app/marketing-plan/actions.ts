"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/error-reporting";
import { canEditMarketingPlan, marketingEntrySchema } from "@/lib/marketing-plan/domain";

export async function saveMarketingEntry(raw: unknown): Promise<{ success: boolean; message: string }> {
  const user = await requirePermission("operations");
  if (!canEditMarketingPlan(user.role)) return { success: false, message: "Pazarlama planını düzenleme yetkiniz yok." };
  const parsed = marketingEntrySchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Alanları kontrol edin." };
  const { id, version, ...input } = parsed.data;
  const data = { ...input, date: input.date ? new Date(`${input.date}T00:00:00Z`) : null };
  try {
    await prisma.$transaction(async tx => {
      let entryId = id;
      const before = id ? await tx.marketingPlanEntry.findUnique({ where: { id } }) : null;
      if (id) {
        if (!before || before.kind !== input.kind || before.year !== input.year) throw new Error("Kayıt bulunamadı veya dönem değişti. Sayfayı yenileyin.");
        const changed = await tx.marketingPlanEntry.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
        if (changed.count !== 1) throw new Error("Kayıt başka bir kullanıcı tarafından değiştirildi. Sayfayı yenileyin.");
      } else entryId = (await tx.marketingPlanEntry.create({ data })).id;
      await tx.auditLog.create({ data: { userId: user.id, action: id ? "MARKETING_PLAN_UPDATED" : "MARKETING_PLAN_CREATED", entityType: "MarketingPlanEntry", entityId: entryId,
        description: `${input.year} pazarlama planı kaydedildi.`, oldValue: before ? JSON.stringify(before) : null, newValue: JSON.stringify(data) } });
    });
    revalidatePath("/marketing-plan");
    return { success: true, message: "Pazarlama planı kaydedildi." };
  } catch (error) {
    const reference = reportError("MARKETING_PLAN_SAVE_FAILED", error);
    return { success: false, message: error instanceof Error && /^(Kayıt bulunamadı|Kayıt başka)/.test(error.message) ? error.message : `Kayıt tamamlanamadı. Referans: ${reference}` };
  }
}
