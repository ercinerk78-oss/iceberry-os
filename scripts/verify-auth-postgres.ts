import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { consumeLoginBudgets, loginBudgetStatement, expiredLoginBudgetsStatement } from "../src/lib/login-rate-limit";

async function main() {
  if (process.env.VERCEL === "1" || process.env.NODE_ENV === "production") throw new Error("Isolated verification only");
  const modulePath = process.env.AUTH_TEST_PGLITE_MODULE;
  if (!modulePath) throw new Error("AUTH_TEST_PGLITE_MODULE must point to a separately installed PGlite module");
  const { PGlite } = await import(pathToFileURL(modulePath).href);
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE TABLE "User" ("id" TEXT PRIMARY KEY); INSERT INTO "User" VALUES ('synthetic-user');`);
    await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated; ALTER DEFAULT PRIVILEGES GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated;');
    await pg.exec(readFileSync(new URL("../prisma/migrations/20261203140000_auth_security/migration.sql", import.meta.url), "utf8"));
    assert.equal((await pg.query('SELECT "sessionVersion" FROM "User"')).rows[0].sessionVersion, 0);
    assert.equal((await pg.query("SELECT relrowsecurity AS enabled FROM pg_class WHERE relname = 'LoginRateLimit'")).rows[0].enabled, true);
    assert.equal((await pg.query(`SELECT has_table_privilege('anon', '"LoginRateLimit"', 'SELECT') AS allowed`)).rows[0].allowed, false);
    assert.equal((await pg.query(`SELECT has_table_privilege('authenticated', '"LoginRateLimit"', 'UPDATE') AS allowed`)).rows[0].allowed, false);

    const reserve = (account: string, network: string | null) => pg.transaction(async (tx: { query: (sql: string, values: unknown[]) => Promise<{ rows: { attempts: number; retryAfterSeconds: number }[] }> }) => {
      return consumeLoginBudgets(account, network, async (key, limit) => {
        const sql = loginBudgetStatement(key, limit);
        return (await tx.query(sql.text, sql.values)).rows[0];
      });
    });
    const attempts = await Promise.all(Array.from({ length: 30 }, () => reserve("account-a", "network-a")));
    assert.equal(attempts.filter(result => result.allowed).length, 10);
    assert.ok(attempts.every(result => result.retryAfterSeconds >= 1 && result.retryAfterSeconds <= 900));
    assert.equal((await pg.query('SELECT "attempts" FROM "LoginRateLimit" WHERE "key" = $1', ["account-a"])).rows[0].attempts, 11);

    const networkResults = await Promise.all(Array.from({ length: 110 }, (_, n) => reserve(`spray-${n}`, "network-spray")));
    assert.equal(networkResults.filter(result => result.allowed).length, 100);
    assert.equal((await pg.query('SELECT COUNT(*)::int AS n FROM "LoginRateLimit" WHERE "key" LIKE $1', ["spray-%"])).rows[0].n, 100);

    await pg.query('UPDATE "LoginRateLimit" SET "expiresAt" = CURRENT_TIMESTAMP - INTERVAL \'1 second\' WHERE "key" = $1', ["account-a"]);
    assert.equal((await reserve("account-a", null)).allowed, true);
    assert.equal((await pg.query('SELECT "attempts" FROM "LoginRateLimit" WHERE "key" = $1', ["account-a"])).rows[0].attempts, 1);

    await pg.exec(`INSERT INTO "LoginRateLimit" SELECT 'expired-' || n, 1, CURRENT_TIMESTAMP - INTERVAL '2 days', CURRENT_TIMESTAMP FROM generate_series(1,70) n;`);
    await pg.query(expiredLoginBudgetsStatement.text, expiredLoginBudgetsStatement.values);
    assert.equal((await pg.query('SELECT COUNT(*)::int AS n FROM "LoginRateLimit" WHERE "key" LIKE $1', ["expired-%"])).rows[0].n, 6);
    assert.equal((await pg.query('SELECT COUNT(*)::int AS n FROM "LoginRateLimit" WHERE "key" = $1', ["account-a"])).rows[0].n, 1);

    await Promise.all(Array.from({ length: 20 }, () => pg.query('UPDATE "User" SET "sessionVersion" = "sessionVersion" + 1 WHERE "id" = $1', ["synthetic-user"])));
    assert.equal((await pg.query('SELECT "sessionVersion" FROM "User"')).rows[0].sessionVersion, 20);
    await assert.rejects(pg.transaction(async (tx: { exec: (sql: string) => Promise<unknown> }) => {
      await tx.exec('UPDATE "User" SET "sessionVersion" = "sessionVersion" + 1');
      throw new Error("synthetic rollback");
    }));
    assert.equal((await pg.query('SELECT "sessionVersion" FROM "User"')).rows[0].sessionVersion, 20);
    console.log("PASS: additive migration, default version, account/network limits, parallel queued attempts, expiry reset, bounded cleanup, atomic increments and rollback on isolated PostgreSQL");
  } finally {
    await pg.close();
  }
}

main().catch(() => {
  console.error("FAIL: isolated authentication PostgreSQL verification");
  process.exitCode = 1;
});
