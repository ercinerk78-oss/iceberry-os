import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { createHmac } from "node:crypto";
import { errorRecord, reportError } from "./error-reporting";
import { safeErrorDigest } from "./error-reference";
import { onRequestError } from "../instrumentation";
import { verifyParasutWebhookSignature } from "./integrations/parasut/webhook-signature";
import { POST } from "../app/api/webhooks/parasut/route";
import { ParasutInvoiceService } from "./integrations/parasut/invoice-service";

const privateText = "customer@example.test +905551234567 password=hidden DATABASE_URL=postgresql://secret:password@host/db access_token=secret-token";

test("error records exclude raw errors, causes, SQL, credentials, arbitrary fields and unknown names", () => {
  const error = Object.assign(new Error(privateText), { code: "P2028", stack: privateText, cause: new Error(privateText), meta: { query: privateText }, request: privateText });
  const record = errorRecord("ORDER_APPROVAL_FAILED", error);
  const serialized = JSON.stringify(record);
  assert.equal(record.code, "P2028");
  assert.equal(record.classification, "TRANSACTION_TIMEOUT");
  assert.match(record.reference, /^[a-f0-9-]{36}$/);
  for (const part of ["customer@example", "90555", "password", "postgresql", "secret-token", "stack", "meta", "request"]) assert.ok(!serialized.includes(part), part);
  const hostile = errorRecord(privateText, { name: privateText, code: privateText, digest: privateText });
  assert.equal(hostile.event, "APPLICATION_ERROR");
  assert.equal(hostile.category, "UnknownError");
  assert.equal(hostile.code, undefined);
  assert.equal(hostile.digest, undefined);
  const getter = new Proxy({}, { get: () => { throw new Error(privateText); } });
  assert.doesNotThrow(() => errorRecord("HOSTILE_ERROR", getter));
});

test("request instrumentation uses route templates and excludes query strings and headers", async t => {
  const logs: string[] = [];
  t.mock.method(console, "error", (value: string) => logs.push(value));
  const error = Object.assign(new Error(privateText), { digest: "123456789" });
  await onRequestError(error, { path: `/candidates/private-person?email=${privateText}`, method: "GET", headers: { authorization: privateText, cookie: privateText } }, {
    routerKind: "App Router", routePath: "/candidates/[id]", routeType: "render", renderSource: "react-server-components", revalidateReason: undefined,
  });
  assert.equal(logs.length, 1);
  const record = JSON.parse(logs[0]);
  assert.equal(record.routePattern, "/candidates/[id]");
  assert.equal(record.digest, "123456789");
  assert.equal(record.method, "GET");
  assert.ok(!logs[0].includes("private-person"));
  assert.ok(!logs[0].includes("customer@example"));
  assert.ok(!logs[0].includes("authorization"));
  assert.ok(!logs[0].includes("cookie"));
  assert.equal(errorRecord("FAILED", error, { routePattern: "/page?password=secret", method: privateText, operation: privateText }).routePattern, undefined);
});

test("reporting returns a searchable reference without logging arbitrary error messages", t => {
  const logs: string[] = [];
  t.mock.method(console, "error", (value: string) => logs.push(value));
  const reference = reportError("RECEIPT_FAILED", new Error(privateText));
  assert.equal(JSON.parse(logs[0]).reference, reference);
  for (const value of [privateText, "token.value", "abc<script>", "1\n2", "1".repeat(21), undefined]) assert.equal(safeErrorDigest(value), undefined);
  assert.equal(safeErrorDigest("123456"), "123456");
});

test("Parasut signature requires a secret and rejects missing, wrong and malformed signatures", () => {
  const body = '{"invoiceId":"test-only"}';
  const signature = createHmac("sha256", "isolated-test-secret").update(body).digest("hex");
  assert.equal(verifyParasutWebhookSignature(body, `sha256=${signature}`, "isolated-test-secret"), true);
  assert.equal(verifyParasutWebhookSignature(body, signature, "isolated-test-secret"), true);
  assert.equal(verifyParasutWebhookSignature(body, signature, undefined), false);
  assert.equal(verifyParasutWebhookSignature(body, signature, "   "), false);
  assert.equal(verifyParasutWebhookSignature(body, null, "isolated-test-secret"), false);
  assert.equal(verifyParasutWebhookSignature(body + " ", signature, "isolated-test-secret"), false);
  assert.equal(verifyParasutWebhookSignature(body, "zz".repeat(32), "isolated-test-secret"), false);
});

test("unconfigured or unverified Parasut webhook never invokes financial processing", async t => {
  const previous = process.env.PARASUT_WEBHOOK_SECRET;
  let processed = 0;
  let failProcessing = false;
  t.mock.method(console, "error", () => {});
  t.mock.method(ParasutInvoiceService.prototype, "handleInvoiceWebhook", async () => { processed++; if (failProcessing) throw new Error(privateText); return {}; });
  try {
    delete process.env.PARASUT_WEBHOOK_SECRET;
    const missing = await POST(new Request("https://example.test/api/webhooks/parasut", { method: "POST", body: privateText }));
    assert.equal(missing.status, 503);
    assert.equal((await missing.json()).error, "webhook_not_configured");
    process.env.PARASUT_WEBHOOK_SECRET = "isolated-test-secret";
    const invalid = await POST(new Request("https://example.test/api/webhooks/parasut", { method: "POST", body: "{}" }));
    assert.equal(invalid.status, 401);
    assert.equal(processed, 0);
    const body = '{"invoiceId":"test-only"}';
    const signature = createHmac("sha256", process.env.PARASUT_WEBHOOK_SECRET).update(body).digest("hex");
    const valid = await POST(new Request("https://example.test/api/webhooks/parasut", { method: "POST", body, headers: { "x-parasut-signature": `sha256=${signature}` } }));
    assert.equal(valid.status, 200);
    assert.equal((await valid.json()).ok, true);
    assert.equal(processed, 1);
    failProcessing = true;
    const failed = await POST(new Request("https://example.test/api/webhooks/parasut", { method: "POST", body, headers: { "x-parasut-signature": `sha256=${signature}` } }));
    const failure = await failed.json();
    assert.equal(failure.error, "processing_failed");
    assert.match(failure.reference, /^[a-f0-9-]{36}$/);
    assert.ok(!JSON.stringify(failure).includes("customer@example"));
  } finally {
    if (previous === undefined) delete process.env.PARASUT_WEBHOOK_SECRET;
    else process.env.PARASUT_WEBHOOK_SECRET = previous;
  }
});

test("durable Meta retry payloads remain intact while runtime logs do not dump error details", () => {
  const service = readFileSync(new URL("./meta/meta-lead-service.ts", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/webhooks/meta/route.ts", import.meta.url), "utf8");
  assert.ok(service.includes("payload: stringifyPayload(input.payload)"));
  assert.ok(service.includes('reportError("META_LEAD_PROCESSING_FAILED", error)'));
  assert.ok(!route.includes("error.stack"));
  assert.ok(!service.includes("reason: message"));
  const page = readFileSync(new URL("../app/error.tsx", import.meta.url), "utf8");
  assert.ok(page.includes("Hata takip kodu:"));
  assert.ok(!page.includes("error.message"));
});

test("application console calls cannot reintroduce raw caught errors or exception details", () => {
  const unsafe: string[] = [];
  function walk(directory: string) {
    for (const item of readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, item.name);
      if (item.isDirectory()) { walk(file); continue; }
      if (!/\.tsx?$/.test(file) || file.endsWith(".test.ts")) continue;
      const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node) {
        if (ts.isCallExpression(node) && /^console\.(error|warn|log)$/.test(node.expression.getText(source))) {
          for (const argument of node.arguments) {
            const text = argument.getText(source);
            if (/^(error|cause)$/.test(text) || /\b(error|cause)\.(message|stack|meta)\b/.test(text)) unsafe.push(`${path.relative(directory, file)}:${text}`);
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  walk(fileURLToPath(new URL("..", import.meta.url)));
  assert.deepEqual(unsafe, []);
});
