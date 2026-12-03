import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export const LOGIN_WINDOW_SECONDS = 15 * 60;
export const ACCOUNT_LOGIN_LIMIT = 10;
export const NETWORK_LOGIN_LIMIT = 100;

export type LoginBudget = { allowed: boolean; retryAfterSeconds: number };
type BudgetRow = { attempts: number; retryAfterSeconds: number };

export function loginRateKey(kind: "account" | "network", value: string, secret: string) {
  if (!secret.trim()) throw new Error("Login rate secret is required");
  return createHmac("sha256", secret).update(`login-budget-v1:${kind}:${value}`).digest("hex");
}

export function trustedLoginIp(h: Pick<Headers, "get">, vercel: boolean) {
  if (!vercel) return null;
  const ip = h.get("x-vercel-forwarded-for")?.trim();
  if (!ip || !isIP(ip)) throw new Error("Trusted login network is unavailable");
  return ip.toLowerCase();
}

export function loginBudgetStatement(key: string, limit: number) {
  return Prisma.sql`
    INSERT INTO "LoginRateLimit" ("key", "attempts", "expiresAt", "updatedAt")
    VALUES (${key}, 1, CURRENT_TIMESTAMP + make_interval(secs => ${LOGIN_WINDOW_SECONDS}), CURRENT_TIMESTAMP)
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN "LoginRateLimit"."expiresAt" <= CURRENT_TIMESTAMP THEN 1
        ELSE LEAST("LoginRateLimit"."attempts" + 1, ${limit + 1}) END,
      "expiresAt" = CASE WHEN "LoginRateLimit"."expiresAt" <= CURRENT_TIMESTAMP
        THEN CURRENT_TIMESTAMP + make_interval(secs => ${LOGIN_WINDOW_SECONDS})
        ELSE "LoginRateLimit"."expiresAt" END,
      "updatedAt" = CURRENT_TIMESTAMP
    RETURNING "attempts", GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("expiresAt" - CURRENT_TIMESTAMP))))::integer AS "retryAfterSeconds"
  `;
}

export const expiredLoginBudgetsStatement = Prisma.sql`
  DELETE FROM "LoginRateLimit" WHERE "key" IN (
    SELECT "key" FROM "LoginRateLimit" WHERE "expiresAt" < CURRENT_TIMESTAMP - INTERVAL '1 day'
    ORDER BY "expiresAt" LIMIT 64 FOR UPDATE SKIP LOCKED
  )
`;

export async function consumeLoginBudgets(
  accountKey: string,
  networkKey: string | null,
  consume: (key: string, limit: number) => Promise<BudgetRow>,
): Promise<LoginBudget> {
  // Always lock network before account, avoiding reverse lock-order deadlocks.
  if (networkKey) {
    const network = await consume(networkKey, NETWORK_LOGIN_LIMIT);
    if (network.attempts > NETWORK_LOGIN_LIMIT) return { allowed: false, retryAfterSeconds: network.retryAfterSeconds };
  }
  const account = await consume(accountKey, ACCOUNT_LOGIN_LIMIT);
  return { allowed: account.attempts <= ACCOUNT_LOGIN_LIMIT, retryAfterSeconds: account.retryAfterSeconds };
}

export async function reserveLoginAttempt(email: string, secret: string, h: Pick<Headers, "get">) {
  const ip = trustedLoginIp(h, process.env.VERCEL === "1");
  const accountKey = loginRateKey("account", email, secret);
  const networkKey = ip ? loginRateKey("network", ip, secret) : null;
  // Finish cleanup before taking budget locks, so it cannot reverse their order.
  await prisma.$executeRaw(expiredLoginBudgetsStatement);
  return prisma.$transaction(async tx => {
    return consumeLoginBudgets(accountKey, networkKey, async (key, limit) => {
      const [row] = await tx.$queryRaw<BudgetRow[]>(loginBudgetStatement(key, limit));
      if (!row) throw new Error("Login budget is unavailable");
      return row;
    });
  }, { maxWait: 3000, timeout: 5000 });
}
