import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

import { proxy } from "../proxy";
import { createSessionToken, SESSION_COOKIE } from "./session-token";
import type { Permission } from "./permissions";

test("signed sessions respect explicit role permissions at the request boundary", async () => {
  const oldSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "isolated-permission-test-secret-not-for-production";
  try {
    const cases: { role: string; permissions: Permission[]; path: string; allowed: boolean }[] = [
      { role: "GENERAL_MANAGER", permissions: ["settings", "users"], path: "/settings/users", allowed: true },
      { role: "GENERAL_MANAGER", permissions: ["dashboard"], path: "/finance", allowed: false },
      { role: "GENERAL_MANAGER", permissions: [], path: "/settings/users", allowed: false },
      { role: "WAREHOUSE_MANAGER", permissions: ["warehouse", "orders"], path: "/warehouse/stock", allowed: true },
      { role: "WAREHOUSE_MANAGER", permissions: ["warehouse", "orders"], path: "/orders", allowed: true },
      { role: "WAREHOUSE_MANAGER", permissions: ["warehouse", "orders"], path: "/orders/admin", allowed: false },
      { role: "WAREHOUSE_MANAGER", permissions: ["warehouse"], path: "/finance", allowed: false },
      { role: "BRANCH_OWNER", permissions: ["operations", "academy.view"], path: "/operations", allowed: true },
      { role: "BRANCH_MANAGER", permissions: ["operations", "academy.view"], path: "/academy", allowed: true },
      { role: "BRANCH_OWNER", permissions: ["operations", "finance", "users"], path: "/finance", allowed: false },
      { role: "BRANCH_MANAGER", permissions: ["users"], path: "/settings/users", allowed: false },
    ];
    for (const item of cases) {
      const token = await createSessionToken({ userId: "test-only", role: item.role, permissions: item.permissions, exp: Date.now() + 60_000 }, process.env.AUTH_SECRET);
      const response = await proxy(new NextRequest(`https://example.test${item.path}`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));
      assert.equal(response.status, item.allowed ? 200 : 307, `${item.role}:${item.path}`);
      if (!item.allowed) assert.equal(new URL(response.headers.get("location")!).pathname, "/unauthorized");
    }
    for (const token of [undefined, "broken.signature", await createSessionToken({ userId: "test-only", role: "GENERAL_MANAGER", exp: Date.now() - 1 }, process.env.AUTH_SECRET)]) {
      const response = await proxy(new NextRequest("https://example.test/settings/users", { headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {} }));
      assert.equal(response.status, 307);
      assert.equal(new URL(response.headers.get("location")!).pathname, "/login");
    }
  } finally {
    if (oldSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = oldSecret;
  }
});

test("missing or placeholder auth secret redirects protected requests without a server error", async () => {
  const previous = process.env.AUTH_SECRET;
  const fallback = "iceberry-development-secret-change-me";
  const token = await createSessionToken({ userId: "test-only", role: "GENERAL_MANAGER", exp: Date.now() + 60_000 }, fallback);
  try {
    for (const value of [undefined, "", "   ", fallback]) {
      if (value === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = value;
      const response = await proxy(new NextRequest("https://example.test/settings/users", { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));
      assert.equal(response.status, 307);
      assert.equal(new URL(response.headers.get("location")!).pathname, "/login");
      assert.equal((await proxy(new NextRequest("https://example.test/login"))).status, 200);
    }
  } finally {
    if (previous === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previous;
  }
});
