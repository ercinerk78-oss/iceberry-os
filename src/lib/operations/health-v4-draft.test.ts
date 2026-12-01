import test from "node:test";
import assert from "node:assert/strict";
import { assertHealthDraftEditable } from "./health-v4-draft";

test("health drafts protect locked records and concurrent edits", () => {
  const updatedAt = new Date("2026-11-30T10:00:00Z");
  assert.doesNotThrow(() => assertHealthDraftEditable(null, ""));
  assert.doesNotThrow(() => assertHealthDraftEditable({ status: "DRAFT", updatedAt }, updatedAt.toISOString()));
  assert.throws(() => assertHealthDraftEditable(null, updatedAt.toISOString()));
  assert.throws(() => assertHealthDraftEditable({ status: "DRAFT", updatedAt }, ""));
  for (const status of ["APPROVED", "SUBMITTED", "LEGACY"]) assert.throws(() => assertHealthDraftEditable({ status, updatedAt }, updatedAt.toISOString()));
});
