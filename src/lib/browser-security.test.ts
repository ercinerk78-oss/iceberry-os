import assert from "node:assert/strict";
import test from "node:test";
import config from "../../next.config";

test("browser protections cover pages and APIs without restricting media or camera", async () => {
  const rules = await config.headers!();
  const globalRule = rules.find(rule => rule.source === "/:path*");
  assert.ok(globalRule);
  const headers = new Headers(globalRule.headers.map(({ key, value }): [string, string] => [key, value]));
  assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(headers.get("X-Frame-Options"), "SAMEORIGIN");
  assert.equal(headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(headers.has("Content-Security-Policy"), false);
  assert.equal(headers.has("Permissions-Policy"), false);
  assert.equal(config.poweredByHeader, false);
  assert.equal(config.experimental?.serverActions && typeof config.experimental.serverActions === "object" && config.experimental.serverActions.bodySizeLimit, "30mb");
});
