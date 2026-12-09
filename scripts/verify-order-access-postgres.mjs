import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

if (process.env.VERCEL === "1" || process.env.NODE_ENV === "production") throw new Error("Isolated verification only");
if (!process.env.ORDER_ACCESS_TEST_PGLITE_MODULE) throw new Error("ORDER_ACCESS_TEST_PGLITE_MODULE is required");
const { PGlite } = await import(pathToFileURL(process.env.ORDER_ACCESS_TEST_PGLITE_MODULE).href);
const migration = await readFile(new URL("../prisma/migrations/20261209100000_limited_order_shortage_access/migration.sql", import.meta.url), "utf8");

for (const scenario of [
  { role: "WAREHOUSE_MANAGER", active: true, archived: false, granted: true },
  { role: "BRANCH_OWNER", active: true, archived: false, granted: false },
  { role: "WAREHOUSE_MANAGER", active: false, archived: false, granted: false },
  { role: "WAREHOUSE_MANAGER", active: true, archived: true, granted: false },
]) {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE "User" (
      "id" TEXT PRIMARY KEY, "email" TEXT UNIQUE NOT NULL, "role" TEXT NOT NULL,
      "isActive" BOOLEAN NOT NULL, "archivedAt" TIMESTAMP,
      "sessionVersion" INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ); CREATE TABLE "AuditLog" (
      "id" TEXT PRIMARY KEY, "action" TEXT NOT NULL, "entityType" TEXT NOT NULL,
      "entityId" TEXT, "description" TEXT NOT NULL, "createdAt" TIMESTAMP NOT NULL
    );`);
    await db.query('INSERT INTO "User" ("id", "email", "role", "isActive", "archivedAt") VALUES ($1, $2, $3, $4, $5)',
      ["target", "ISMAIL.HEPSEVER@GMAIL.COM", scenario.role, scenario.active, scenario.archived ? new Date("2026-01-01T00:00:00Z") : null]);
    await db.exec(`INSERT INTO "User" ("id", "email", "role", "isActive") VALUES ('other', 'other@example.test', 'WAREHOUSE_MANAGER', true);`);
    await db.exec(migration);
    const result = (await db.query('SELECT "orderShortageAccess", "sessionVersion", "role" FROM "User" WHERE "id" = $1', ["target"])).rows[0];
    assert.equal(result.orderShortageAccess, scenario.granted);
    assert.equal(result.sessionVersion, scenario.granted ? 1 : 0);
    assert.equal(result.role, scenario.role);
    const other = (await db.query('SELECT "orderShortageAccess", "sessionVersion" FROM "User" WHERE "id" = $1', ["other"])).rows[0];
    assert.equal(other.orderShortageAccess, false);
    assert.equal(other.sessionVersion, 0);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM "AuditLog"')).rows[0].n, scenario.granted ? 1 : 0);
  } finally {
    await db.close();
  }
}
console.log("PASS: isolated PostgreSQL migration; only the active central target account is granted, other accounts and roles stay unchanged, old session revoked, audit retained.");
