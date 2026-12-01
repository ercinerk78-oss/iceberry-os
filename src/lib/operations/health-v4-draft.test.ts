import test from "node:test";
import assert from "node:assert/strict";
import { assertHealthDraftEditable, loadMonthlyHealthDraft, saveMonthlyHealthDraft } from "./health-v4-draft";
import type { Prisma } from "@prisma/client";

test("health drafts protect locked records and concurrent edits", () => {
  const updatedAt = new Date("2026-11-30T10:00:00Z");
  assert.doesNotThrow(() => assertHealthDraftEditable(null, ""));
  assert.doesNotThrow(() => assertHealthDraftEditable({ status: "DRAFT", updatedAt }, updatedAt.toISOString()));
  assert.doesNotThrow(() => assertHealthDraftEditable({ status: "TEST_DRAFT", updatedAt }, updatedAt.toISOString()));
  assert.throws(() => assertHealthDraftEditable(null, updatedAt.toISOString()));
  assert.throws(() => assertHealthDraftEditable({ status: "DRAFT", updatedAt }, ""));
  for (const status of ["APPROVED", "SUBMITTED", "LEGACY"]) assert.throws(() => assertHealthDraftEditable({ status, updatedAt }, updatedAt.toISOString()));
});

test("trial values save and reload in revision zero without modifying operational records", async () => {
  const now = new Date("2026-12-01T10:00:00Z");
  let stored: Record<string, unknown> | null = null;
  let timelineCount = 0, lockCount = 0, financeAuditCount = 0;
  const tx = {
    $queryRaw: async () => { lockCount++; return []; },
    branch: { findFirst: async () => ({ id: "branch", branchName: "Gerçek şube", openingDate: null, concept: null, conceptType: null }) },
    branchAudit: { findMany: async () => [] }, document: { findMany: async () => [] },
    branchHealthScoreSnapshot: {
      findUnique: async ({ where }: { where: { branchId_evaluationMonth_revision: { revision: number } } }) => {
        assert.equal(where.branchId_evaluationMonth_revision.revision, 0); return stored;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => { stored = { ...data, id: "trial", updatedAt: now }; return stored; },
      update: async ({ data }: { data: Record<string, unknown> }) => { stored = { ...stored, ...data, updatedAt: new Date(now.getTime() + 1000) }; return stored; },
    },
    branchTimelineEvent: { create: async ({ data }: { data: { oldValue: string; newValue: string } }) => { assert.ok(!data.oldValue.includes("amountDue")); assert.ok(!data.newValue.includes("amountDue")); timelineCount++; } },
    auditLog: { create: async () => { financeAuditCount++; } },
  } as unknown as Prisma.TransactionClient;
  const inputs = { google: { stars: 4, reviews: 100, target: 100 } };
  const saved = await saveMonthlyHealthDraft(tx, "branch", "2027-01", "user", inputs, "", now);
  assert.equal(saved.status, "TEST_DRAFT");
  assert.equal(saved.revision, 0);
  const reloaded = await loadMonthlyHealthDraft(tx, "branch", "2027-01", null, now);
  assert.deepEqual(reloaded.inputs, inputs);
  assert.equal(reloaded.results.find(row => row.code === "GOOGLE")!.score, 85);
  await saveMonthlyHealthDraft(tx, "branch", "2027-01", "user", { ...inputs, instagram: { previous: 100, current: 105 } }, saved.updatedAt.toISOString(), now);
  await assert.rejects(() => saveMonthlyHealthDraft(tx, "branch", "2027-01", "user", inputs, "", now));
  assert.equal(timelineCount, 2);
  assert.equal(lockCount, 3);
  const finance = { amountDue: 10000, paid: 8000, onTime: 6000, maxOverdueDays: 31, confirmed: true };
  const currentVersion = (await loadMonthlyHealthDraft(tx, "branch", "2027-01", null, now)).draft!.updatedAt.toISOString();
  await saveMonthlyHealthDraft(tx, "branch", "2027-01", "user", { ...inputs, finance }, currentVersion, now, true);
  assert.equal(financeAuditCount, 1);
  const withFinance = await loadMonthlyHealthDraft(tx, "branch", "2027-01", null, now);
  assert.equal(withFinance.results.find(row => row.code === "FINANCE")!.score, 66);
  await saveMonthlyHealthDraft(tx, "branch", "2027-01", "other-user", inputs, withFinance.draft!.updatedAt.toISOString(), now, false);
  const preserved = await loadMonthlyHealthDraft(tx, "branch", "2027-01", null, now);
  assert.deepEqual(preserved.inputs.finance, finance);
  assert.equal(financeAuditCount, 1);
  // No stock, finance, branch update or automatic-source model exists on this fixture.
});
