import type { Prisma } from "@prisma/client";
import { HealthAuditError, physicalHealthSchema, validatePhysicalReport } from "./health-v4-physical";

export function optionalPhysicalHealthInput(branchId: string, form: FormData) {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const fields = ["reportDocumentId", "auditDate", "auditor", "score", "summary"];
  if (!fields.some(name => text(name)) && form.get("critical") !== "on" && form.get("foodSafetyOpen") !== "on") return null;
  const parsed = physicalHealthSchema.safeParse({ branchId, reportDocumentId: text("reportDocumentId"), auditDate: text("auditDate"), auditor: text("auditor"), score: text("score") ? Number(text("score")) : NaN, summary: text("summary"), critical: form.get("critical") === "on", foodSafetyOpen: form.get("foodSafetyOpen") === "on" });
  if (!parsed.success) throw new HealthAuditError("Fiziki denetim: rapor, tarih, denetçi ve 0–100 arası puanı tamamlayın.");
  return parsed.data;
}

export async function saveOptionalHealthAudit(tx: Prisma.TransactionClient, input: ReturnType<typeof optionalPhysicalHealthInput>, userId: string, now = new Date()) {
  if (!input) return false;
  const date = new Date(`${input.auditDate}T00:00:00+03:00`);
  if (!Number.isFinite(date.getTime()) || date.toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" }) !== input.auditDate) throw new HealthAuditError("Geçerli bir denetim tarihi girin.");
  const report = await tx.document.findUnique({ where: { id: input.reportDocumentId }, include: { healthAudit: true } });
  validatePhysicalReport(report ? { ...report, healthAudit: null } : null, input.branchId, date, now);
  if (report?.healthAudit) {
    const existing = report.healthAudit;
    if (existing.branchId === input.branchId && existing.auditDate.getTime() === date.getTime() && existing.score === input.score && existing.healthAuditorName === input.auditor && (existing.summary ?? "") === input.summary && existing.healthCriticalViolation === input.critical && existing.healthCriticalFoodSafetyOpen === input.foodSafetyOpen) return true;
    throw new HealthAuditError("Bu rapor daha önce kaydedilmiş. Önceki denetim değiştirilmedi; tüm girişleri kontrol edin.");
  }
  const audit = await tx.branchAudit.create({ data: { branchId: input.branchId, title: "Şube sağlık puanı fiziki denetimi", auditDate: date, score: input.score, summary: input.summary, createdById: userId, reportDocumentId: input.reportDocumentId, healthAuditorName: input.auditor, healthCriticalViolation: input.critical, healthCriticalFoodSafetyOpen: input.foodSafetyOpen } });
  await tx.branchTimelineEvent.create({ data: { branchId: input.branchId, userId, action: "HEALTH_AUDIT_CREATED", entityType: "BranchAudit", entityId: audit.id, description: "Fiziki denetim raporu birleşik sağlık kaydıyla onaya hazırlandı." } });
  return true;
}
