import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("../../app/api/webhooks/meta/route.ts", import.meta.url), "utf8");
const service = readFileSync(new URL("./meta-lead-service.ts", import.meta.url), "utf8");

test("Meta debug logs do not include verify token or raw webhook bodies", () => {
  assert.doesNotMatch(route, /"hub\.verify_token"\s*:\s*verifyToken/);
  assert.doesNotMatch(route, /payload:\s*raw\b/);
  assert.doesNotMatch(service, /console\.(?:log|warn|error)\([^\n]*,\s*(?:raw|payload)\s*\)/);
  assert.doesNotMatch(service, /payload:\s*input\.payload/);
});

test("log redaction preserves verification, processing and durable retry payloads", () => {
  assert.match(route, /service\.verifyWebhookChallenge\(request\.nextUrl\.searchParams\)/);
  assert.match(route, /service\.processWebhook\(raw,\s*signature\)/);
  assert.match(service, /payload:\s*stringifyPayload\(input\.payload\)/);
});
