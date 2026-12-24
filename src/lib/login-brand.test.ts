import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("login refresh keeps the existing server action and credential field contract", () => {
  const form = readFileSync("src/components/auth/login-form.tsx", "utf8");
  assert.match(form, /useActionState\(login, \{ error: "" \}\)/);
  assert.match(form, /form action=\{action\}/);
  assert.match(form, /name="email" type="email" autoComplete="email"/);
  assert.match(form, /name="password" type="password" autoComplete="current-password" required/);
  assert.match(form, /name="remember" type="checkbox"/);
  assert.match(form, /disabled=\{pending\}/);
  assert.doesNotMatch(form, /fetch\(|localStorage|console\.log|setSession/);
});

test("login branding shares the official logo and exposes accessible errors and labels", () => {
  const page = readFileSync("src/app/login/page.tsx", "utf8");
  const form = readFileSync("src/components/auth/login-form.tsx", "utf8");
  assert.match(page, /<BrandLogo/);
  assert.match(page, /<LoginForm/);
  assert.match(page, /min-h-dvh/);
  assert.match(form, /role="alert"/);
  assert.match(form, /htmlFor="login-email"/);
  assert.match(form, /htmlFor="login-password"/);
});

test("only the exact public logo asset is allowed before authentication", () => {
  const proxy = readFileSync("src/proxy.ts", "utf8");
  assert.match(proxy, /path === "\/iceberry-logo\.png"/);
  assert.doesNotMatch(proxy, /path\.startsWith\("\/iceberry/);
  assert.match(proxy, /if \(!session\) return loginRedirect\(request\)/);
});
