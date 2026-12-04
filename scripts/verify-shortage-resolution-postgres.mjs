import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

if (process.env.VERCEL || process.env.NODE_ENV === "production") throw new Error("Isolated verification only");
if (!process.env.AUTH_TEST_PGLITE_MODULE) throw new Error("A local PGlite module is required");
const { PGlite } = await import(pathToFileURL(process.env.AUTH_TEST_PGLITE_MODULE).href);
const db = new PGlite();
try {
  await db.exec(`CREATE TABLE "FranchiseOrderItem" (id TEXT PRIMARY KEY, quantity DOUBLE PRECISION, "manualShortShipment" BOOLEAN, "manualMissingQuantity" DOUBLE PRECISION);
    INSERT INTO "FranchiseOrderItem" VALUES ('synthetic', 10, true, 3);`);
  await db.exec(readFileSync(new URL("../prisma/migrations/20261204140000_shortage_resolution/migration.sql", import.meta.url), "utf8"));
  const row = (await db.query('SELECT * FROM "FranchiseOrderItem"')).rows[0];
  assert.equal(row.quantity, 10);
  assert.equal(row.manualMissingQuantity, 3);
  assert.equal(row.manualShortShipment, true);
  assert.equal(row.shortShipmentResolvedAt, null);
  assert.equal(row.shortShipmentResolvedBy, null);
  console.log("PASS: additive shortage tracking migration preserves quantities and historical flags");
} finally { await db.close(); }
