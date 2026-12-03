import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { apiAuthorization } from "./api-authorization";
import { academyProgramScope } from "./academy-access";
import { hasPermission } from "./permissions";
import { sourceTypeFromUrl } from "./academy-lms";

const user = { id: "test-user", name: "Test", email: "test@example.test", role: "GENERAL_MANAGER", isActive: true, permissions: ["documents"] as ("documents")[] };

test("API authorization checks current permissions, not a previously signed role snapshot", async () => {
  assert.equal((await apiAuthorization("documents", async () => null)).response?.status, 401);
  assert.equal((await apiAuthorization("documents", async () => ({ ...user, isActive: false }))).response?.status, 401);
  assert.equal((await apiAuthorization("documents", async () => ({ ...user, permissions: [] }))).response?.status, 403);
  assert.equal((await apiAuthorization("documents", async () => ({ ...user, role: "BRANCH_OWNER" }))).response?.status, 403);
  assert.equal((await apiAuthorization("documents", async () => user)).response, null);
  assert.equal(hasPermission("GENERAL_MANAGER", "documents.manage", user.permissions), false);
  assert.equal(hasPermission("GENERAL_MANAGER", "documents.manage", ["documents", "documents.manage"]), true);
});

test("every exported document mutation checks read AND management rights before any database work", () => {
  const source = readFileSync(new URL("../app/documents/actions.ts", import.meta.url), "utf8");
  const ast = ts.createSourceFile("actions.ts", source, ts.ScriptTarget.Latest, true);
  const actions = ast.statements.filter(ts.isFunctionDeclaration).filter(node => node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword));
  assert.equal(actions.length, 5);
  for (const action of actions) {
    const statements = action.body!.statements;
    assert.equal(statements[0].getText(ast), 'await requirePermission("documents");', action.name!.text);
    assert.equal(statements[1].getText(ast), 'await requirePermission("documents.manage");', action.name!.text);
  }
});

test("branch academy scope includes published own-user or own-branch assignments only", () => {
  const scope = academyProgramScope("user-a", "BRANCH_OWNER", ["branch-a"]);
  assert.deepEqual(scope, { archivedAt: null, status: "PUBLISHED", assignments: { some: { OR: [{ userId: "user-a" }, { branchId: { in: ["branch-a"] } }] } } });
  assert.deepEqual(academyProgramScope("user-a", "BRANCH_MANAGER", []), { archivedAt: null, status: "PUBLISHED", assignments: { some: { OR: [{ userId: "user-a" }] } } });
  assert.deepEqual(academyProgramScope("central", "GENERAL_MANAGER", null), { archivedAt: null });
});

test("media, program lists and progress updates share scope and never update another learner assignment", () => {
  const media = readFileSync(new URL("../app/api/academy/media/[id]/route.ts", import.meta.url), "utf8");
  assert.ok(media.includes('apiAuthorization("academy.view")'));
  assert.ok(media.indexOf("if (access.response)") < media.indexOf("prisma.academyMediaAsset"));
  assert.ok(media.includes("program: academyProgramScope(user.id, user.role, branchIds)"));
  const actions = readFileSync(new URL("../app/academy/actions.ts", import.meta.url), "utf8");
  const progress = actions.slice(actions.indexOf("export async function recordLessonProgress"), actions.indexOf("export async function assignTraining"));
  assert.ok(progress.includes('requirePermission("academy.view")'));
  assert.ok(progress.includes("program: academyProgramScope(user.id, user.role, branchIds)"));
  const assignment = progress.slice(progress.indexOf("tx.trainingAssignment.findFirst"), progress.indexOf("orderBy:"));
  assert.ok(assignment.includes("userId: user.id"));
  assert.ok(!assignment.includes("branchId"));
  const page = readFileSync(new URL("../app/academy/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes('requirePermission("academy.view")'));
  assert.ok(page.includes("canAssign ? prisma.user.findMany"));
  assert.ok(page.includes("assignment: assignmentWhere"));
});

test("academy external redirects reject deceptive hosts, credentials and non-HTTPS links", () => {
  for (const value of ["https://youtube.com.evil.test/video", "https://notyoutube.com/video", "https://evil.test/vimeo.com", "http://youtube.com/video", "https://user:pass@youtube.com/video", "javascript:alert(1)"]) assert.equal(sourceTypeFromUrl(value), null);
  assert.equal(sourceTypeFromUrl("https://player.vimeo.com/video/1"), "VIMEO");
});

test("anonymous branch scope never defaults to unrestricted access", () => {
  const source = readFileSync(new URL("./branch-access.ts", import.meta.url), "utf8");
  const scope = source.slice(source.indexOf("export async function branchScopeWhere"), source.indexOf("export async function canAccessBranch"));
  assert.ok(scope.includes("await requireUser()"));
  assert.ok(!scope.includes("!user"));
});

test("audit evidence is authorized and branch-scoped before record or file access", () => {
  const source = readFileSync(new URL("../app/api/audit-evidence/[id]/route.ts", import.meta.url), "utf8");
  assert.ok(source.indexOf('apiAuthorization("operations")') < source.indexOf("prisma.auditEvidence"));
  assert.ok(source.includes("audit: { branchId: { in: branchIds } }"));
  assert.ok(source.includes("document.branchId !== evidence.audit.branchId"));
  assert.ok(source.includes("documentResponseHeaders"));
});
