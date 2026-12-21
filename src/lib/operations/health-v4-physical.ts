import { z } from "zod";
import { DAY_MS, healthResult } from "./health-v4";

export class HealthAuditError extends Error {}
export const physicalHealthSchema = z.object({
  branchId: z.string().min(1), reportDocumentId: z.string().min(1),
  auditDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  auditor: z.string().trim().min(2).max(150), score: z.number().min(0).max(100),
  summary: z.string().trim().max(4000), critical: z.boolean(), foodSafetyOpen: z.boolean(),
}).strict();

export function validatePhysicalReport(document: { branchId: string | null; archivedAt: Date | null; filePath: string; fileSize: number; healthAudit: unknown } | null, branchId: string, auditDate: Date, now: Date) {
  if (!document || document.branchId !== branchId || document.archivedAt || !document.filePath || document.fileSize <= 0) throw new HealthAuditError("Şubeye bağlı, arşivlenmemiş bir denetim raporu seçin.");
  if (document.healthAudit) throw new HealthAuditError("Bu rapor daha önce bir denetime bağlanmış.");
  if (!Number.isFinite(auditDate.getTime()) || auditDate > now) throw new HealthAuditError("Denetim tarihi geçersiz veya gelecekte.");
}

export type PhysicalHealthAudit = {
  id: string; branchId: string; status: string; score: number | null; auditDate: Date;
  approvedAt: Date | null; approvedById: string | null; healthCriticalFoodSafetyOpen: boolean;
  reportDocument: { id: string; branchId: string | null; archivedAt: Date | null; filePath: string; fileSize: number } | null;
};
export function physicalAuditHealth(audit: PhysicalHealthAudit | null, branchId: string, activityEnd: Date, asOf: Date) {
  const waiting = () => ({ result: healthResult("PHYSICAL_AUDIT", "WAITING_DATA", "Onaylı ve rapora bağlı fiziki denetim bekleniyor."), criticalFoodSafetyVerified: false });
  if (!audit || audit.branchId !== branchId || audit.status !== "APPROVED" || !audit.approvedAt || !Number.isFinite(audit.approvedAt.getTime()) || audit.approvedAt > asOf || !audit.approvedById || !Number.isFinite(audit.auditDate.getTime()) || audit.auditDate > asOf || audit.auditDate >= activityEnd || !audit.reportDocument || audit.reportDocument.branchId !== branchId || audit.reportDocument.archivedAt || !audit.reportDocument.filePath || audit.reportDocument.fileSize <= 0 || audit.score == null || !Number.isFinite(audit.score) || audit.score < 0 || audit.score > 100) return waiting();
  const ageDays = Math.floor((activityEnd.getTime() - audit.auditDate.getTime()) / DAY_MS);
  return {
    result: healthResult("PHYSICAL_AUDIT", "CALCULATED", "Dönem için geçerli en son merkez onaylı denetim raporunun puanı kullanıldı.", audit.score,
      { auditDate: audit.auditDate.toISOString(), ageDays, criticalFoodSafetyOpen: audit.healthCriticalFoodSafetyOpen }, [audit.id, audit.reportDocument.id], "4.3-physical-latest-approved-report"),
    criticalFoodSafetyVerified: audit.healthCriticalFoodSafetyOpen,
  };
}
