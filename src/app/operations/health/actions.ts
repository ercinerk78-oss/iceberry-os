"use server";

import { reportError } from "@/lib/error-reporting";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { healthPreviewScope } from "@/lib/operations/health-v4-access";
import { healthPeriod, supplyHealth, HEALTH_SUPPLY_TARGET } from "@/lib/operations/health-v4";
import { manualHealthSchema } from "@/lib/operations/health-v4-manual";
import { saveMonthlyHealthDraft } from "@/lib/operations/health-v4-draft";
import { hasPermissionWithOverrides } from "@/lib/permissions";
import { optionalPhysicalHealthInput, saveOptionalHealthAudit } from "@/lib/operations/health-v4-save";
import { HealthAuditError } from "@/lib/operations/health-v4-physical";
import { evaluationBranchWhere, isEvaluationExcludedHotel } from "@/lib/branch-evaluation-eligibility";

export async function saveHealthDraftAction(_state: { message: string; version: string }, form: FormData) {
  const version = String(form.get("version") ?? "");
  const user = await requirePermission("operations");
  const branchId = String(form.get("branchId") ?? "");
  const month = String(form.get("month") ?? "");
  try {
    const period = healthPeriod(month, new Date(), true);
    const assigned = user.role === "FRANCHISE_MANAGER" ? await prisma.branchUser.findMany({ where: { userId: user.id }, select: { branchId: true } }) : [];
    const scope = healthPreviewScope(user.role, assigned.map(row => row.branchId));
    if (scope && !scope.includes(branchId)) return { message: "Bu şubeyi düzenleme yetkiniz yok.", version };
    const raw = String(form.get("inputs") ?? "");
    if (raw.length > 30_000) return { message: "Girilen veri çok uzun.", version };
    const parsed = manualHealthSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { message: parsed.error.issues.some(issue => issue.path[0] === "historicalSupply") ? "Kasım alım tutarını ve Paraşüt kayıtlarıyla doğrulama kutusunu kontrol edin." : "Eksik veya geçersiz alan var. Vadesinde ödeme ≤ tahsilat ≤ vadesi gelen tutar olmalı; doğrulama kutularını da kontrol edin.", version };
    const canEditFinance = hasPermissionWithOverrides(user.role, "finance", user.permissions);
    if (parsed.data.finance && !canEditFinance) return { message: "Finansal yükümlülükleri değiştirme yetkiniz yok.", version };
    const physical = optionalPhysicalHealthInput(branchId, form);
    const saved = await prisma.$transaction(async tx => {
      const branch = await tx.branch.findFirst({ where: evaluationBranchWhere({ id: branchId, archivedAt: null }), select: { branchName: true, concept: true, conceptType: true } });
      if (!branch || isEvaluationExcludedHotel(branch)) throw new HealthAuditError("Şube bulunamadı veya değerlendirme dışındadır.");
      const now = new Date();
      const draft = await saveMonthlyHealthDraft(tx, branchId, month, user.id, parsed.data, version, now, canEditFinance);
      await saveOptionalHealthAudit(tx, physical, user.id, now);
      return draft;
    }, { timeout: 60_000 });
    revalidatePath("/operations/health");
    return { message: `${period.trial ? "Deneme kriterleri kaydedildi. Resmî dönem verilerinden ayrıdır." : "Değerlendirme kriterleri kaydedildi."}${physical ? " Fiziki denetim kaydı saklandı; mevcut onay durumu korundu." : ""}`, version: saved.updatedAt.toISOString() };
  } catch (error) {
    reportError("HEALTH_V4_DRAFT_SAVE_FAILED", error);
    const message = error instanceof HealthAuditError || (error instanceof Error && /^(Manuel merkez alımı|Bu değerlendirme kilitli|Kayıt başka bir işlemde|Gelecek ay|Geçerli bir değerlendirme)/.test(error.message)) ? error.message : "Hiçbir kriter kaydedilemedi. Girişler korunuyor; bağlantıyı ve veritabanı güncellemesini kontrol edin.";
    return { message, version };
  }
}

export async function simulateHealthSupplyAction(_state: { message: string; result: Record<string, string> | null }, form: FormData) {
  const user = await requirePermission("operations");
  try { healthPreviewScope(user.role, []); } catch { return { message: "Bu hesap için yetkiniz yok.", result: null }; }
  const grossInput = String(form.get("grossRevenue") ?? "").trim();
  const purchaseInput = String(form.get("grossPurchases") ?? "").trim();
  const revenue = Number(grossInput), purchases = Number(purchaseInput);
  if (!grossInput || !purchaseInput || !Number.isFinite(revenue) || !Number.isFinite(purchases) || revenue <= 0 || purchases < 0 || revenue > 1e12 || purchases > 1e12) return { message: "Pozitif ciro ve sıfır veya üzeri merkez alımı girin.", result: null };
  const row = supplyHealth({ netRevenue: revenue, netPurchases: purchases, expectedRatio: HEALTH_SUPPLY_TARGET, activeDays: 60, sourceRecordIds: [], issues: [] });
  const raw = row.rawInputSnapshot;
  return { message: "Yalnızca deneme hesabı; kayıtlara işlenmedi.", result: Object.fromEntries(["expectedAmount", "actualRatio", "coverage", "shortfall", "testScore"].map(key => [key, String(raw[key])])) };
}
