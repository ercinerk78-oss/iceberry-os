import { randomBytes, scrypt as callback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { MAX_PASSWORD_LENGTH } from "./password-policy";

const scrypt = promisify(callback);
const storedPattern = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/i;
const dummySalt = "0".repeat(32);
const dummyHash = Buffer.alloc(64);

export async function hashPassword(password: string) {
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Şifre 1 ile ${MAX_PASSWORD_LENGTH} karakter arasında olmalıdır.`);
  }
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (!password || password.length > MAX_PASSWORD_LENGTH) return false;
  const match = typeof stored === "string" && stored.length === 168 ? storedPattern.exec(stored) : null;
  // Missing and corrupt records still pay the same password-derivation cost.
  const derived = await scrypt(password, match ? match[1] : dummySalt, 64) as Buffer;
  const expected = match ? Buffer.from(match[2], "hex") : dummyHash;
  return timingSafeEqual(expected, derived) && Boolean(match);
}

