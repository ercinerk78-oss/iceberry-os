import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

if (process.env.VERCEL || process.env.NODE_ENV === "production") throw new Error("Isolated verification only");
if (!process.env.AUTH_TEST_PGLITE_MODULE) throw new Error("A local PGlite module is required");
const { PGlite } = await import(pathToFileURL(process.env.AUTH_TEST_PGLITE_MODULE).href);
const db = new PGlite();
try {
  await db.exec(`CREATE TABLE "FranchiseOrderItem" (id TEXT PRIMARY KEY, quantity DOUBLE PRECISION);
    INSERT INTO "FranchiseOrderItem" VALUES ('ruby',1),('milk',10),('other-source',1),('other-target',10);
    CREATE ROLE anon; CREATE ROLE authenticated;
    ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated;`);
  await db.exec(readFileSync(new URL("../prisma/migrations/20261204150000_shortage_substitution/migration.sql", import.meta.url), "utf8"));
  const insert = (id, source, target, status = "WAITING", quantity = 10) => db.query(`INSERT INTO "ShortageSubstitution" (id,"sourceItemId","replacementItemId","sourceQuantity","replacementQuantity",status,note,"createdById","updatedAt") VALUES ($1,$2,$3,1,$4,$5,'synthetic','user',CURRENT_TIMESTAMP)`, [id, source, target, quantity, status]);
  await insert("p1", "ruby", "milk");
  await assert.rejects(insert("duplicate-source", "ruby", "other-target"));
  await assert.rejects(insert("duplicate-target", "other-source", "milk"));
  await db.exec(`UPDATE "ShortageSubstitution" SET status='CANCELLED' WHERE id='p1'`);
  await insert("p2", "ruby", "milk", "COMPLETED");
  await assert.rejects(insert("reuse-shipped-target", "other-source", "milk"));
  await assert.rejects(insert("zero", "other-source", "other-target", "WAITING", 0));
  await assert.rejects(insert("nan", "other-source", "other-target", "WAITING", "NaN"));
  await assert.rejects(db.exec(`DELETE FROM "FranchiseOrderItem" WHERE id='ruby'`));
  for (const role of ["anon", "authenticated"]) assert.equal((await db.query(`SELECT has_table_privilege('${role}', '"ShortageSubstitution"', 'SELECT') AS allowed`)).rows[0].allowed, false);
  assert.equal((await db.query(`SELECT relrowsecurity FROM pg_class WHERE relname='ShortageSubstitution'`)).rows[0].relrowsecurity, true);
  assert.equal((await db.query('SELECT quantity FROM "FranchiseOrderItem" WHERE id=$1', ["ruby"])).rows[0].quantity, 1);
  assert.equal((await db.query('SELECT quantity FROM "FranchiseOrderItem" WHERE id=$1', ["milk"])).rows[0].quantity, 10);
  console.log("PASS: substitution migration, active uniqueness, no double use of completed shipment, cancellation history, amount checks, protected references and RLS");
} finally { await db.close(); }
