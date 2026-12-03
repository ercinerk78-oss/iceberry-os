import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyParasutWebhookSignature(raw: string, signature: string | null, secret: string | undefined) {
  if (!secret?.trim() || !signature) return false;
  const normalized = signature.replace(/^sha256=/, "");
  if (!/^[a-f0-9]{64}$/i.test(normalized)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(normalized, "hex"));
}
