"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireCentralOrderMutationPermission } from "@/lib/auth";
import { reportError } from "@/lib/error-reporting";
import { changeShortageSubstitution, createShortageSubstitution } from "@/lib/shortage-substitution-service";
import { shortageSubstitutionSchema, SubstitutionError } from "@/lib/shortage-substitution";

function refresh() { for (const path of ["/orders", "/orders/admin", "/warehouse/orders", "/warehouse/shipments"]) revalidatePath(path); }
function failure(error: unknown) {
  if (error instanceof SubstitutionError) return { ok: false, message: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { ok: false, message: "Bu eksik veya muadil ürün kalemi başka bir bağlantıda kullanılıyor." };
  reportError("SHORTAGE_SUBSTITUTION_FAILED", error);
  return { ok: false, message: "Bağlantı güncellenemedi veya eş zamanlı değişti. Sayfayı yenileyerek kontrol edin." };
}
export async function saveShortageSubstitution(raw: unknown) {
  const user = await requireCentralOrderMutationPermission();
  const parsed = shortageSubstitutionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Sipariş, muadil ürün, miktar ve en az 3 karakterlik açıklamayı kontrol edin." };
  try { await createShortageSubstitution(parsed.data, { id: user.id, name: user.name }); refresh(); return { ok: true, message: "Muadil bağlantısı kaydedildi. Yeterli fiili sevk varsa eski eksik kapatıldı; yoksa muadil sevki bekleniyor." }; }
  catch (error) { return failure(error); }
}
export async function runShortageSubstitution(raw: unknown) {
  const user = await requireCentralOrderMutationPermission();
  const parsed = z.object({ id: z.string().min(1).max(100), command: z.enum(["check", "cancel"]) }).strict().safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Muadil bağlantısı seçilmedi." };
  try {
    const completed = await changeShortageSubstitution(parsed.data.id, parsed.data.command, { id: user.id, name: user.name }); refresh();
    return { ok: true, message: parsed.data.command === "cancel" ? "Bağlantı iptal edildi. Eski eksik sevk açık kaldı." : completed ? "Fiili sevk doğrulandı; eski eksik muadil ürünle tamamlandı." : "Yeterli fiili sevk henüz doğrulanmadı. Muadil sevki bekleniyor; iptal edilen siparişleri de kontrol edin." };
  } catch (error) { return failure(error); }
}
