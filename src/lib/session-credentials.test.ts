import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { sessionCredentialTag, matchesSessionCredentials } from "./session-credentials";
import { createSessionToken, verifySessionToken } from "./session-token";

const secret = "test-only-session-secret";
const user = { id: "synthetic-user", passwordHash: "synthetic-password-hash", role: "WAREHOUSE_MANAGER", permissions: ["warehouse", "orders"] };

test("password resets and effective permission or role changes invalidate old sessions", () => {
  const tag = sessionCredentialTag(user, secret);
  assert.equal(matchesSessionCredentials(tag, user, secret), true);
  for (const changed of [
    { ...user, passwordHash: "new-hash" },
    { ...user, role: "BRANCH_OWNER" },
    { ...user, permissions: ["warehouse"] },
    { ...user, permissions: [] },
    { ...user, id: "other-user" },
  ]) assert.equal(matchesSessionCredentials(tag, changed, secret), false);
  assert.equal(matchesSessionCredentials(tag, user, "other-secret"), false);
  assert.equal(matchesSessionCredentials(tag, { ...user, permissions: ["orders", "warehouse", "orders"] }, secret), true);
});

test("legacy and malformed credential tags fail closed without leaking the password hash", async () => {
  for (const tag of [undefined, null, "", "a", "z".repeat(64), {}, "a".repeat(66)]) {
    assert.equal(matchesSessionCredentials(tag, user, secret), false);
  }
  const credentialTag = sessionCredentialTag(user, secret);
  const token = await createSessionToken({ userId: user.id, role: user.role, exp: Date.now() + 60_000, credentialTag }, secret);
  const payload = await verifySessionToken(token, secret);
  assert.equal(payload?.credentialTag, credentialTag);
  assert.equal(JSON.stringify(payload).includes(user.passwordHash), false);
  assert.throws(() => sessionCredentialTag(user, " "));
});

test("server authorization checks current credentials and only returns safe user fields", () => {
  const auth = readFileSync(new URL("./auth.ts", import.meta.url), "utf8");
  assert.match(auth, /passwordHash: true/);
  assert.match(auth, /if \(!matchesSessionCredentials\(payload\.credentialTag/);
  assert.match(auth, /isActive: true, archivedAt: null/);
  const returned = auth.slice(auth.indexOf("  return {"), auth.indexOf("export async function requireUser"));
  assert.doesNotMatch(returned, /passwordHash|\.\.\.user/);
});
