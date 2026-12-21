import { Prisma } from "@prisma/client";
import { calculateManualHealth, manualHealthSchema, mergeManualFinance } from "./health-v4-manual";
import { loadHealthV4Preview } from "./health-v4-sources";
import { defaultHealthWeights, HEALTH_V4_VERSION, summarizeHealth } from "./health-v4";
import { physicalAuditHealth } from "./health-v4-physical";
import { assertHistoricalSupplyPeriod, historicalManualSupply } from "./health-v4-historical-supply";
import { historicalPortal } from "./health-v4-historical-portal";

export function assertHealthDraftEditable(existing: { status: string; updatedAt: Date } | null, version: string) {
  if (existing && !["DRAFT", "TEST_DRAFT"].includes(existing.status)) throw new Error("Bu değerlendirme kilitli; taslak olarak değiştirilemez.");
  if ((existing?.updatedAt.toISOString() ?? "") !== version) throw new Error("Kayıt başka bir işlemde güncellendi. Sayfayı yenileyip tekrar deneyin.");
}

export async function loadMonthlyHealthDraft(tx: Prisma.TransactionClient, branchId: string, month: string, ratio: number | null = null, now = new Date()) {
  const preview = await loadHealthV4Preview(tx, branchId, month, ratio, now);
  const revision = preview.period.trial ? 0 : 1;
  const draft = await tx.branchHealthScoreSnapshot.findUnique({ where: { branchId_evaluationMonth_revision: { branchId, evaluationMonth: month, revision } } });
  const inputs = manualHealthSchema.parse(draft?.manualInputs ?? {});
  const manual = calculateManualHealth(inputs);
  const audits = await tx.branchAudit.findMany({ where: { branchId, reportDocumentId: { not: null } }, include: { reportDocument: true }, orderBy: [{ auditDate: "desc" }, { approvedAt: "desc" }, { id: "asc" }] });
  const approved = audits.find(row => row.status === "APPROVED" && row.approvedAt && row.approvedAt <= preview.period.asOf && row.auditDate < preview.period.activityEnd);
  const physical = physicalAuditHealth(approved ?? null, branchId, preview.period.trial && !preview.period.historicalTrial ? preview.period.asOf : preview.period.activityEnd, preview.period.asOf);
  const results = preview.results.map(row => row.code === "PORTAL" ? historicalPortal(row, month, inputs.historicalPortalExcluded) : row.code === "PHYSICAL_AUDIT" ? physical.result : row.code === "SUPPLY" ? historicalManualSupply(row, month, inputs.historicalSupply) : manual.find(item => item.code === row.code) ?? row);
  const documents = await tx.document.findMany({ where: { branchId, archivedAt: null, healthAudit: null, fileSize: { gt: 0 } }, select: { id: true, originalFileName: true }, orderBy: { uploadedAt: "desc" } });
  return { ...preview, automaticSupply: preview.results.find(row => row.code === "SUPPLY")!, results, summary: summarizeHealth(results, defaultHealthWeights, physical.criticalFoodSafetyVerified), criticalFoodSafetyVerified: physical.criticalFoodSafetyVerified, draft, inputs, documents, audits: audits.map(row => ({ id: row.id, date: row.auditDate.toISOString(), score: row.score, status: row.status, version: row.updatedAt.toISOString(), reportId: row.reportDocumentId, reportName: row.reportDocument?.originalFileName ?? "" })) };
}

export async function saveMonthlyHealthDraft(tx: Prisma.TransactionClient, branchId: string, month: string, userId: string, inputs: unknown, version: string, now = new Date(), canEditFinance = false) {
  const submitted = manualHealthSchema.parse(inputs);
  assertHistoricalSupplyPeriod(month, submitted.historicalSupply);
  if (submitted.historicalPortalExcluded && month !== "2026-11") throw new Error("Portal istisnası yalnız Kasım 2026 testinde kullanılabilir.");
  // Serialize saves for this branch/month before checking the optimistic version.
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`health-v4:${branchId}:${month}`}))`;
  const current = await loadMonthlyHealthDraft(tx, branchId, month, null, now);
  assertHealthDraftEditable(current.draft, version);
  const parsed = mergeManualFinance(current.inputs, submitted, canEditFinance);
  const manual = calculateManualHealth(parsed);
  const automaticPortal = (await loadHealthV4Preview(tx, branchId, month, null, now)).results.find(row => row.code === "PORTAL")!;
  const results = current.results.map(row => row.code === "PORTAL" ? historicalPortal(automaticPortal, month, parsed.historicalPortalExcluded) : row.code === "SUPPLY" ? historicalManualSupply(current.automaticSupply, month, parsed.historicalSupply) : manual.find(item => item.code === row.code) ?? row);
  const summary = summarizeHealth(results, defaultHealthWeights, current.criticalFoodSafetyVerified);
  const data = {
    score: summary.rawScore, coverage: summary.coverage,
    manualInputs: JSON.parse(JSON.stringify(parsed)) as Prisma.InputJsonValue,
    criterionResults: JSON.parse(JSON.stringify(results)) as Prisma.InputJsonValue,
    weightsSnapshot: JSON.stringify(defaultHealthWeights), ruleSetVersion: HEALTH_V4_VERSION,
    calculatedAt: now,
  };
  const saved = current.draft
    ? await tx.branchHealthScoreSnapshot.update({ where: { id: current.draft.id }, data })
    : await tx.branchHealthScoreSnapshot.create({ data: { ...data, branchId, evaluationMonth: month, revision: current.period.trial ? 0 : 1, status: current.period.trial ? "TEST_DRAFT" : "DRAFT", createdById: userId } });
  const financeChanged = JSON.stringify(current.inputs.finance) !== JSON.stringify(parsed.finance);
  if (financeChanged) await tx.auditLog.create({ data: {
    userId, action: "HEALTH_MANUAL_FINANCE_SAVED", entityType: "BranchHealthScoreSnapshot", entityId: saved.id,
    description: `${month} dönemi sağlık puanı için muhasebe programı manuel finans girişi.`,
    oldValue: JSON.stringify(current.inputs.finance ?? null), newValue: JSON.stringify(parsed.finance ?? null),
  } });
  await tx.branchTimelineEvent.create({ data: {
    branchId, userId, action: "HEALTH_DRAFT_SAVED", entityType: "BranchHealthScoreSnapshot", entityId: saved.id,
    oldValue: JSON.stringify({ ...current.inputs, finance: undefined }), newValue: JSON.stringify({ ...parsed, finance: undefined, financeChanged }),
    description: `${month} başlangıçlı iki aylık sağlık puanı ${current.period.trial ? "deneme kaydı" : "taslağı"} kaydedildi.`,
  } });
  return saved;
}
