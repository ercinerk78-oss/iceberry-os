import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { scryptSync } from "node:crypto";
import { hashPassword, verifyPassword } from "./password";
import { MAX_PASSWORD_LENGTH } from "./password-policy";
import { loginSchema } from "./validations/login";

test("existing scrypt format and exact password characters remain compatible", async () => {
  const password = "  Test-only Şifre 123!  ";
  const stored = await hashPassword(password);
  assert.match(stored, /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
  assert.equal(await verifyPassword(password, stored), true);
  assert.equal(await verifyPassword(password.trim(), stored), false);
  assert.equal(await verifyPassword("wrong", stored), false);
  assert.notEqual(await hashPassword(password), stored);
  const legacySalt = "1234567890abcdef1234567890abcdef";
  const legacy = `scrypt:${legacySalt}:${scryptSync(password, legacySalt, 64).toString("hex")}`;
  assert.equal(await verifyPassword(password, legacy), true);
});

test("missing and malformed hashes reject credentials without throwing", async () => {
  const stored = await hashPassword("test-only-password");
  for (const value of [null, undefined, "", "scrypt:a:b", stored + ":extra", stored.replace("scrypt", "other"), stored.replace(/.$/, "z")]) {
    assert.equal(await verifyPassword("test-only-password", value), false);
  }
});

test("oversized inputs are rejected, never silently truncated", async () => {
  const long = "x".repeat(MAX_PASSWORD_LENGTH + 1);
  assert.equal(loginSchema.safeParse({ email: "person@example.test", password: long }).success, false);
  assert.equal(loginSchema.safeParse({ email: "x".repeat(255) + "@example.test", password: "valid" }).success, false);
  assert.equal(loginSchema.parse({ email: " person@example.test ", password: " exact " }).password, " exact ");
  assert.equal(await verifyPassword(long, null), false);
  await assert.rejects(hashPassword(long));
  const boundary = "x".repeat(MAX_PASSWORD_LENGTH);
  assert.equal(await verifyPassword(boundary, await hashPassword(boundary)), true);
});

test("login derives passwords before checking whether the account exists", () => {
  const actions = readFileSync(new URL("../app/login/actions.ts", import.meta.url), "utf8");
  assert.match(actions, /await verifyPassword\(parsed\.data\.password, user\?\.passwordHash\)/);
  assert.ok(actions.indexOf("const passwordValid") < actions.indexOf("if (!user || user.archivedAt"));
});
