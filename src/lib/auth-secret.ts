export function authSecret(): string | null {
  const value = process.env.AUTH_SECRET;
  if (!value?.trim() || value === "iceberry-development-secret-change-me") return null;
  return value;
}
