import { createHmac, timingSafeEqual } from "node:crypto";

type SessionCredentials = {
  id: string;
  passwordHash: string;
  role: string;
  permissions: readonly string[];
};

export function sessionCredentialTag(user: SessionCredentials, secret: string) {
  if (!secret.trim() || !user.passwordHash) throw new Error("Session credentials are required");
  const value = JSON.stringify([
    "iceberry-session-credentials-v1", user.id, user.passwordHash, user.role,
    [...new Set(user.permissions)].sort(),
  ]);
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function matchesSessionCredentials(tag: unknown, user: SessionCredentials, secret: string) {
  if (typeof tag !== "string" || !/^[a-f0-9]{64}$/.test(tag)) return false;
  const expected = sessionCredentialTag(user, secret);
  return timingSafeEqual(Buffer.from(tag, "hex"), Buffer.from(expected, "hex"));
}
