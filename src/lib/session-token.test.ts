import assert from "node:assert/strict";
import test from "node:test";
import { createSessionToken, verifySessionToken, type SessionPayload } from "./session-token";

const secret = "isolated-session-security-test-key";
const payload: SessionPayload = { userId: "test-user", role: "GENERAL_MANAGER", permissions: ["dashboard"], exp: Date.now() + 60_000 };

test("sessions preserve the existing signed token format", async () => {
  const token = await createSessionToken(payload, secret);
  assert.deepEqual(await verifySessionToken(token, secret), payload);
  assert.equal(await verifySessionToken(token, "different-secret"), null);
  assert.equal(await verifySessionToken(`${token}.extra`, secret), null);
  assert.equal(await verifySessionToken(token, ""), null);
  assert.equal(await verifySessionToken("a".repeat(8193), secret), null);
  assert.equal(await verifySessionToken("broken.signature", secret), null);
  await assert.rejects(createSessionToken(payload, ""));
});

test("signed but malformed session payloads fail closed", async () => {
  const invalid = [
    { ...payload, exp: Date.now() - 1 },
    { ...payload, exp: "9999999999999" },
    { ...payload, userId: "" },
    { ...payload, role: [] },
    { ...payload, permissions: "users" },
    { ...payload, permissions: [123] },
    null,
  ];
  for (const value of invalid) {
    const token = await createSessionToken(value as unknown as SessionPayload, secret);
    assert.equal(await verifySessionToken(token, secret), null);
  }
});
