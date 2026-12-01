import test from "node:test";
import assert from "node:assert/strict";
import { physicalAuditHealth, validatePhysicalReport, type PhysicalHealthAudit } from "./health-v4-physical";
const now = new Date("2026-11-30T10:00:00Z");
const report = { id: "report", branchId: "branch", archivedAt: null, filePath: "/report.pdf", fileSize: 100, healthAudit: null };
const audit: PhysicalHealthAudit = { id: "audit", branchId: "branch", status: "APPROVED", score: 85, auditDate: new Date("2026-11-01T00:00:00Z"), approvedAt: new Date("2026-11-02T00:00:00Z"), approvedById: "manager", healthCriticalFoodSafetyOpen: true, reportDocument: report };
test("physical health requires approved branch-matched report and preserves the numeric score", () => {
  const result = physicalAuditHealth(audit, "branch", now, now);
  assert.equal(result.result.score, 85);
  assert.equal(result.criticalFoodSafetyVerified, true);
  assert.equal(physicalAuditHealth({ ...audit, auditDate: new Date(now.getTime() - 90 * 86400000) }, "branch", now, now).result.dataStatus, "CALCULATED");
  assert.equal(physicalAuditHealth({ ...audit, auditDate: new Date(now.getTime() - 90 * 86400000 - 1) }, "branch", now, now).result.dataStatus, "STALE");
  for (const patch of [{ status: "DRAFT" }, { reportDocument: null }, { approvedById: null }, { branchId: "other" }, { score: null }, { approvedAt: new Date("2026-12-01") }]) {
    const result = physicalAuditHealth({ ...audit, ...patch }, "branch", now, now);
    assert.equal(result.result.score, null);
    assert.equal(result.criticalFoodSafetyVerified, false);
  }
});
test("reports older than 90 days do not contribute points, open safety still matters", () => {
  const result = physicalAuditHealth({ ...audit, auditDate: new Date(now.getTime() - 91 * 86400000) }, "branch", now, now);
  assert.equal(result.result.dataStatus, "STALE");
  assert.equal(result.result.score, null);
  assert.equal(result.criticalFoodSafetyVerified, true);
});
test("report validation rejects duplicates, foreign branches, archives and future dates", () => {
  assert.doesNotThrow(() => validatePhysicalReport(report, "branch", now, now));
  for (const patch of [{ branchId: "other" }, { archivedAt: now }, { fileSize: 0 }, { filePath: "" }, { healthAudit: { id: "used" } }]) assert.throws(() => validatePhysicalReport({ ...report, ...patch }, "branch", now, now));
  assert.throws(() => validatePhysicalReport(null, "branch", now, now));
  assert.throws(() => validatePhysicalReport(report, "branch", new Date("2027-01-01"), now));
});
