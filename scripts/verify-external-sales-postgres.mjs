import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

if (process.env.VERCEL || process.env.NODE_ENV === "production") throw new Error("Isolated verification only");
if (!process.env.AUTH_TEST_PGLITE_MODULE) throw new Error("A local PGlite module is required");
const { PGlite } = await import(pathToFileURL(process.env.AUTH_TEST_PGLITE_MODULE).href);
const db = new PGlite();
try {
  await db.exec(`CREATE TABLE "FranchiseOrder" (id TEXT PRIMARY KEY, "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE "FranchiseOrderItem" (id TEXT PRIMARY KEY, quantity DOUBLE PRECISION);
    INSERT INTO "FranchiseOrder" (id) VALUES ('legacy');
    INSERT INTO "FranchiseOrderItem" VALUES ('legacy-item', 12);
    CREATE ROLE anon; CREATE ROLE authenticated;
    ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated;`);
  await db.exec(readFileSync(new URL("../prisma/migrations/20261203150000_external_sales/migration.sql", import.meta.url), "utf8"));
  assert.equal((await db.query('SELECT quantity, "invoicedQuantity" FROM "FranchiseOrderItem"')).rows[0].quantity, 12);
  assert.equal((await db.query('SELECT "invoicedQuantity" FROM "FranchiseOrderItem"')).rows[0].invoicedQuantity, 0);
  assert.equal((await db.query('SELECT "salesPaymentStatus" FROM "FranchiseOrder"')).rows[0].salesPaymentStatus, "UNPAID");
  assert.equal((await db.query("SELECT relrowsecurity AS enabled FROM pg_class WHERE relname = 'SalesCustomer'")).rows[0].enabled, true);
  for (const role of ["anon", "authenticated"]) assert.equal((await db.query(`SELECT has_table_privilege('${role}', '"SalesCustomer"', 'SELECT') AS allowed`)).rows[0].allowed, false);
  await db.exec(`INSERT INTO "SalesCustomer" (id,name,"taxNumber","updatedAt") VALUES ('c','Synthetic','1234567890',CURRENT_TIMESTAMP);
    UPDATE "FranchiseOrder" SET "salesCustomerId"='c' WHERE id='legacy';`);
  await assert.rejects(db.exec(`DELETE FROM "SalesCustomer" WHERE id='c'`));
  await assert.rejects(db.exec(`INSERT INTO "SalesCustomer" (id,name,"taxNumber","updatedAt") VALUES ('duplicate','Synthetic','1234567890',CURRENT_TIMESTAMP)`));
  console.log("PASS: additive migration, legacy quantities, defaults, customer uniqueness, protected relation and restricted API roles");
} finally {
  await db.close();
}
