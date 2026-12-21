"use server";

import { reportError } from "@/lib/error-reporting";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { healthPreviewScope } from "@/lib/operations/health-v4-access";
import { HealthAuditError, physicalHealthSchema, validatePhysicalReport } from "@/lib/operations/health-v4-physical";
import { evaluationBranchWhere, isEvaluationExcludedHotel } from "@/lib/branch-evaluation-eligibility";

export async function physicalHealthAction(_state: { message: string; success?: boolean }, form: FormData) {
  const user = await requirePermission("operations");
  const branchId = String(form.get("branchId") ?? "");
  try {
    const assignments = user.role === "FRANCHISE_MANAGER" ? await prisma.branchUser.findMany({ where: { userId: user.id }, select: { branchId: true } }) : [];
    const scope = healthPreviewScope(user.role, assignments.map(row => row.branchId));
    if (scope && !scope.includes(branchId)) throw new HealthAuditError("Bu şubeyi düzenleme yetkiniz yok.");
    await prisma.$transaction(async tx => {
      const branch = await tx.branch.findFirst({ where: evaluationBranchWhere({ id: branchId, archivedAt: null }), select: { branchName: true, concept: true, conceptType: true } });
      if (!branch || isEvaluationExcludedHotel(branch)) throw new HealthAuditError("Şube bulunamadı veya otel olduğu için değerlendirme dışındadır.");
      if (form.get("intent") === "approve") {
        if (!["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(user.role)) throw new HealthAuditError("Denetim onayı için merkez yönetici yetkisi gerekir.");
        const id = String(form.get("auditId") ?? "");
        const audit = await tx.branchAudit.findFirst({ where: { id, branchId }, include: { reportDocument: true } });
        if (!audit || audit.status !== "DRAFT" || audit.updatedAt.toISOString() !== form.get("version")) throw new HealthAuditError("Denetim değişmiş veya onaylanmış. Sayfayı yenileyin.");
        validatePhysicalReport(audit.reportDocument ? { ...audit.reportDocument, healthAudit: null } : null, branchId, audit.auditDate, new Date());
        if (audit.score == null || audit.score < 0 || audit.score > 100 || !audit.healthAuditorName) throw new HealthAuditError("Denetim puanı veya denetçi bilgisi eksik.");
        const changed = await tx.branchAudit.updateMany({ where: { id, branchId, status: "DRAFT", updatedAt: audit.updatedAt }, data: { status: "APPROVED", approvedAt: new Date(), approvedById: user.id, completedAt: new Date() } });
        if (changed.count !== 1) throw new HealthAuditError("Denetim başka bir işlemde güncellendi.");
        await tx.branchTimelineEvent.create({ data: { branchId, userId: user.id, action: "HEALTH_AUDIT_APPROVED", entityType: "BranchAudit", entityId: id, description: "Fiziki denetim raporu ve manuel puanı merkez tarafından onaylandı." } });
      } else {
        const rawScore = String(form.get("score") ?? "").trim();
        if (!rawScore) throw new HealthAuditError("Denetim puanını girin.");
        const parsed = physicalHealthSchema.safeParse({ branchId, reportDocumentId: form.get("reportDocumentId"), auditDate: form.get("auditDate"), auditor: form.get("auditor"), score: Number(rawScore), summary: String(form.get("summary") ?? ""), critical: form.get("critical") === "on", foodSafetyOpen: form.get("foodSafetyOpen") === "on" });
        if (!parsed.success) throw new HealthAuditError("Denetim tarihi, denetçi, rapor ve 0–100 arası puanı kontrol edin.");
        const input = parsed.data;
        const date = new Date(`${input.auditDate}T00:00:00+03:00`);
        if (date.toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" }) !== input.auditDate) throw new HealthAuditError("Geçerli bir denetim tarihi girin.");
        const report = await tx.document.findUnique({ where: { id: input.reportDocumentId }, include: { healthAudit: { select: { id: true } } } });
        validatePhysicalReport(report, branchId, date, new Date());
        const audit = await tx.branchAudit.create({ data: { branchId, title: "Şube sağlık puanı fiziki denetimi", auditDate: date, score: input.score, summary: input.summary, createdById: user.id, reportDocumentId: input.reportDocumentId, healthAuditorName: input.auditor, healthCriticalViolation: input.critical, healthCriticalFoodSafetyOpen: input.foodSafetyOpen } });
        await tx.branchTimelineEvent.create({ data: { branchId, userId: user.id, action: "HEALTH_AUDIT_CREATED", entityType: "BranchAudit", entityId: audit.id, description: "Fiziki denetim raporu manuel puanla onaya hazırlandı." } });
      }
    });
    revalidatePath("/operations/health");
    return { success: true, message: form.get("intent") === "approve" ? "Denetim onaylandı." : "Denetim kaydedildi; merkez onayı bekliyor. Diğer manuel kriterler için Taslağı Kaydet işlemini kullanın." };
  } catch (error) {
    reportError("HEALTH_PHYSICAL_AUDIT_FAILED", error);
    return { success: false, message: error instanceof HealthAuditError ? error.message : "İşlem tamamlanamadı. Rapor daha önce kullanılmış olabilir; bağlantıyı ve veritabanı güncellemesini kontrol edin." };
  }
}
