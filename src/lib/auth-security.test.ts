import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { ACCOUNT_LOGIN_LIMIT, NETWORK_LOGIN_LIMIT, consumeLoginBudgets, loginRateKey, trustedLoginIp, loginBudgetStatement } from "./login-rate-limit";
import { sessionVersionMatches } from "./session-version";
import { revokeUserSessions } from "./session-revocation";
import { createSessionToken, verifySessionToken, type SessionPayload } from "./session-token";

test("login budgets enforce account and shared network limits before credential lookup", async () => {
  const counts = new Map<string, number>();
  const consume = async (key: string, limit: number) => {
    const attempts = Math.min((counts.get(key) ?? 0) + 1, limit + 1);
    counts.set(key, attempts);
    return { attempts, retryAfterSeconds: 900 };
  };
  for (let n = 0; n < ACCOUNT_LOGIN_LIMIT; n++) assert.equal((await consumeLoginBudgets("a", "net", consume)).allowed, true);
  assert.deepEqual(await consumeLoginBudgets("a", "net", consume), { allowed: false, retryAfterSeconds: 900 });
  for (let n = 0; n < NETWORK_LOGIN_LIMIT - ACCOUNT_LOGIN_LIMIT - 1; n++) assert.equal((await consumeLoginBudgets(`b${n}`, "net", consume)).allowed, true);
  assert.equal((await consumeLoginBudgets("never-created", "net", consume)).allowed, false);
  assert.equal(counts.has("never-created"), false);
});

test("rate keys hide email and IP, distinguish dimensions, and never trust arbitrary proxy headers", () => {
  const account = loginRateKey("account", "person@example.test", "test-secret");
  assert.match(account, /^[a-f0-9]{64}$/);
  assert.notEqual(account, loginRateKey("network", "person@example.test", "test-secret"));
  assert.notEqual(account, loginRateKey("account", "person@example.test", "other-secret"));
  const h = new Headers({ "x-vercel-forwarded-for": "192.0.2.10", "x-forwarded-for": "203.0.113.1" });
  assert.equal(trustedLoginIp(h, true), "192.0.2.10");
  assert.equal(trustedLoginIp(h, false), null);
  assert.throws(() => trustedLoginIp(new Headers({ "x-forwarded-for": "192.0.2.10" }), true));
  assert.throws(() => trustedLoginIp(new Headers({ "x-vercel-forwarded-for": "1.1.1.1, 2.2.2.2" }), true));
  assert.throws(() => loginRateKey("account", "anything", ""));
  const query = loginBudgetStatement(account, 10);
  assert.match(query.text, /ON CONFLICT/);
  assert.match(query.text, /CURRENT_TIMESTAMP/);
  assert.ok(!query.text.includes(account));
});

test("revoked session versions stay invalid even when identical permissions are restored", async () => {
  assert.equal(sessionVersionMatches(undefined, 0), true);
  assert.equal(sessionVersionMatches(undefined, 1), false);
  assert.equal(sessionVersionMatches(0, 1), false);
  assert.equal(sessionVersionMatches(1, 1), true);
  for (const bad of [-1, "1", null, 0.5, NaN, Infinity]) assert.equal(sessionVersionMatches(bad, 1), false);
  const secret = "test-only-version-secret";
  for (const sessionVersion of [-1, 0.5, "1", null]) {
    const token = await createSessionToken({ userId: "test", role: "GENERAL_MANAGER", exp: Date.now() + 60_000, sessionVersion } as SessionPayload, secret);
    assert.equal(await verifySessionToken(token, secret), null);
  }
});

test("revocation atomically increments the version and records the actor without changing password or permissions", async () => {
  const calls: unknown[] = [];
  const tx = { user: { update: async (arg: unknown) => calls.push(arg) }, auditLog: { create: async (arg: unknown) => calls.push(arg) } } as unknown as Prisma.TransactionClient;
  await revokeUserSessions(tx, "target", "actor");
  assert.deepEqual(calls[0], { where: { id: "target" }, data: { sessionVersion: { increment: 1 } } });
  assert.match(JSON.stringify(calls[1]), /SESSIONS_REVOKED/);
  assert.doesNotMatch(JSON.stringify(calls), /passwordHash|permissions/);
});

test("server guard and administrative changes all enforce permanent session revocation", () => {
  const auth = readFileSync(new URL("./auth.ts", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../app/settings/users/actions.ts", import.meta.url), "utf8");
  const revoke = readFileSync(new URL("../app/settings/users/session-actions.ts", import.meta.url), "utf8");
  const login = readFileSync(new URL("../app/login/actions.ts", import.meta.url), "utf8");
  assert.match(auth, /if \(!sessionVersionMatches\(payload.sessionVersion, user.sessionVersion\)\) return null/);
  assert.equal((actions.match(/sessionVersion: \{ increment: 1 \}/g) ?? []).length, 5);
  assert.ok(revoke.indexOf('requirePermission("users")') < revoke.indexOf("prisma.$transaction"));
  assert.ok(login.indexOf("const budget = await reserveLoginAttempt") < login.indexOf("prisma.user.findUnique"));
  assert.match(login, /LOGIN_RATE_LIMIT_UNAVAILABLE/);
});
