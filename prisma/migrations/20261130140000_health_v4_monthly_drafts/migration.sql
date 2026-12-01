-- Preserve all legacy scores and audit records. No data is deleted or recalculated.
ALTER TABLE "BranchHealthScoreSnapshot"
  ALTER COLUMN "score" DROP NOT NULL,
  ADD COLUMN "evaluationMonth" TEXT,
  ADD COLUMN "ruleSetVersion" TEXT NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "manualInputs" JSONB,
  ADD COLUMN "criterionResults" JSONB,
  ADD COLUMN "exclusionApprovals" JSONB,
  ADD COLUMN "coverage" DECIMAL(5,2),
  ADD COLUMN "riskLevel" TEXT,
  ADD COLUMN "createdById" TEXT,
  ADD COLUMN "approvedById" TEXT,
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX "BranchHealthScoreSnapshot_branchId_evaluationMonth_revision_key"
  ON "BranchHealthScoreSnapshot"("branchId", "evaluationMonth", "revision");
CREATE INDEX "BranchHealthScoreSnapshot_evaluationMonth_status_idx"
  ON "BranchHealthScoreSnapshot"("evaluationMonth", "status");

ALTER TABLE "BranchAudit"
  ADD COLUMN "reportDocumentId" TEXT,
  ADD COLUMN "healthAuditorName" TEXT,
  ADD COLUMN "healthCriticalViolation" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "healthCriticalFoodSafetyOpen" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "BranchAudit_reportDocumentId_key" ON "BranchAudit"("reportDocumentId");
ALTER TABLE "BranchAudit" ADD CONSTRAINT "BranchAudit_reportDocumentId_fkey"
  FOREIGN KEY ("reportDocumentId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
