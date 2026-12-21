import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { optionalPhysicalHealthInput, saveOptionalHealthAudit } from "./health-v4-save";

function form(patch: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(patch)) data.set(key, value);
  return data;
}
const valid = { reportDocumentId: "report", auditDate: "2026-11-15", auditor: "Denetçi", score: "80", summary: "Not" };
const now = new Date("2026-12-21T10:00:00Z");

test("blank audit is optional, partial audit is rejected and zero score is preserved", () => {
  assert.equal(optionalPhysicalHealthInput("branch", form()), null);
  const partials: Record<string, string>[] = [{ score: "80" }, { critical: "on" }, { summary: "Not" }];
  for (const partial of partials) assert.throws(() => optionalPhysicalHealthInput("branch", form(partial)));
  assert.equal(optionalPhysicalHealthInput("branch", form({ ...valid, score: "0" }))!.score, 0);
});

test("unified audit validates reports and dates, saves without approval and deduplicates repeated saves", async () => {
  let audit: Record<string, unknown> | null = null;
  let created = 0, timeline = 0;
  const tx = {
    document: { findUnique: async () => ({ id: "report", branchId: "branch", archivedAt: null, filePath: "/private.pdf", fileSize: 100, healthAudit: audit }) },
    branchAudit: { create: async ({ data }: { data: Record<string, unknown> }) => {
      assert.equal(data.approvedAt, undefined);
      assert.equal(data.status, undefined);
      created++;
      audit = { ...data, id: "audit", status: "DRAFT" };
      return audit;
    } },
    branchTimelineEvent: { create: async () => { timeline++; } },
  } as unknown as Prisma.TransactionClient;
  assert.equal(await saveOptionalHealthAudit(tx, null, "user", now), false);
  await assert.rejects(() => saveOptionalHealthAudit(tx, optionalPhysicalHealthInput("branch", form({ ...valid, auditDate: "2099-01-01" })), "user", now));
  assert.equal(created, 0);
  const input = optionalPhysicalHealthInput("branch", form(valid));
  await saveOptionalHealthAudit(tx, input, "user", now);
  await saveOptionalHealthAudit(tx, input, "user", now);
  assert.equal(created, 1);
  assert.equal(timeline, 1);
  await assert.rejects(() => saveOptionalHealthAudit(tx, { ...input!, score: 90 }, "user", now));
  await assert.rejects(() => saveOptionalHealthAudit(tx, { ...input!, branchId: "other" }, "user", now));
  assert.equal(created, 1);
});

test("one form submits both criteria and audit through the same transaction with authorization", () => {
  const action = readFileSync("src/app/operations/health/actions.ts", "utf8");
  const page = readFileSync("src/app/operations/health/page.tsx", "utf8");
  const manual = readFileSync("src/components/operations/health-v4-manual-form.tsx", "utf8");
  assert.match(action, /prisma\.\$transaction\(async tx => \{[\s\S]*saveMonthlyHealthDraft\(tx,[\s\S]*await saveOptionalHealthAudit\(tx, physical/);
  assert.match(action, /requirePermission\("operations"\)/);
  assert.match(action, /scope && !scope.includes\(branchId\)/);
  assert.match(action, /parsed.data.finance && !canEditFinance/);
  assert.match(manual, /<HealthPhysicalFields documents=\{documents\} optional/);
  assert.match(manual, /onReset=\{event => event.preventDefault\(\)\}/);
  assert.match(manual, /"Kaydet"/);
  assert.match(page, /<HealthPhysicalForm[^\n]*historyOnly/);
});
