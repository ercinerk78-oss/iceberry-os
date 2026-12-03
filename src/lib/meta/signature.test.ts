import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { metaConfig } from "./config";
import { verifyMetaSignature } from "./client";
import { POST } from "../../app/api/webhooks/meta/route";
import { NextRequest } from "next/server";

test("Meta signatures fail closed regardless of integration enablement", () => {
  const original = { ...metaConfig };
  try {
    for (const enabled of [true, false]) {
      metaConfig.enabled = enabled;
      for (const secret of ["", "   "]) {
        metaConfig.appSecret = secret;
        assert.equal(verifyMetaSignature("{}", null), false);
      }
    }
    metaConfig.appSecret = "test-only-secret";
    const raw = '{"object":"page"}';
    const signature = `sha256=${createHmac("sha256", metaConfig.appSecret).update(raw).digest("hex")}`;
    assert.equal(verifyMetaSignature(raw, signature), true);
    assert.equal(verifyMetaSignature(raw, signature.toUpperCase().replace("SHA256", "sha256")), true);
    for (const bad of [null, "sha256=", `${signature}00`, ` ${signature}`, "sha256=" + "z".repeat(64)]) {
      assert.equal(verifyMetaSignature(raw, bad), false);
    }
    assert.equal(verifyMetaSignature(raw + " ", signature), false);
  } finally {
    Object.assign(metaConfig, original);
  }
});

test("Meta rejects untrusted requests before scheduling background work", async t => {
  const original = metaConfig.appSecret;
  t.mock.method(console, "error", () => {});
  const request = () => new NextRequest("https://example.test/api/webhooks/meta", { method: "POST", body: "{}" });
  try {
    metaConfig.appSecret = "";
    assert.equal((await POST(request())).status, 503);
    metaConfig.appSecret = "test-only-secret";
    const response = await POST(request());
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, "invalid_signature");
  } finally {
    metaConfig.appSecret = original;
  }
});
