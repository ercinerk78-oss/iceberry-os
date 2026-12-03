import { safeErrorDigest } from "@/lib/error-reference";

type ErrorContext = { routePattern?: string; method?: string; operation?: string };
const names = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ZodError", "PrismaClientKnownRequestError", "PrismaClientUnknownRequestError", "PrismaClientInitializationError", "PrismaClientValidationError", "PrismaClientRustPanicError"]);
const operations = new Set(["render", "route", "action", "proxy"]);
const methods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const classifications: Record<string, string> = {
  P1000: "DATABASE_AUTHENTICATION", P1001: "DATABASE_UNAVAILABLE", P1002: "DATABASE_TIMEOUT",
  P2002: "DUPLICATE_RECORD", P2003: "RELATED_RECORD_CONSTRAINT", P2021: "SCHEMA_MISSING",
  P2022: "FIELD_MISSING", P2025: "RECORD_NOT_FOUND", P2028: "TRANSACTION_TIMEOUT", P2034: "CONCURRENT_TRANSACTION",
};

function property(error: unknown, key: string): unknown {
  try { return error && typeof error === "object" ? Reflect.get(error, key) : undefined; } catch { return undefined; }
}

export function errorRecord(event: string, error: unknown, context: ErrorContext = {}) {
  const name = property(error, "name");
  const rawCode = property(error, "code");
  const code = typeof rawCode === "string" && /^P\d{4}$/.test(rawCode) ? rawCode : undefined;
  return {
    timestamp: new Date().toISOString(),
    event: /^[A-Z][A-Z0-9_]{0,79}$/.test(event) ? event : "APPLICATION_ERROR",
    reference: crypto.randomUUID(),
    category: typeof name === "string" && names.has(name) ? name : "UnknownError",
    code,
    classification: (code && classifications[code]) || (name === "ZodError" ? "VALIDATION_ERROR" : name === "SyntaxError" ? "INVALID_JSON" : "APPLICATION_ERROR"),
    digest: safeErrorDigest(property(error, "digest")),
    routePattern: context.routePattern && /^\/[a-zA-Z0-9_./()[\]-]{0,180}$/.test(context.routePattern) ? context.routePattern : undefined,
    method: methods.has(context.method ?? "") ? context.method : undefined,
    operation: operations.has(context.operation ?? "") ? context.operation : undefined,
  };
}

export function reportError(event: string, error: unknown, context: ErrorContext = {}) {
  const record = errorRecord(event, error, context);
  console.error(JSON.stringify(record));
  return record.reference;
}
