import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { receiptDifference, receiptDocument, receiptHistoryFilter } from "./goods-receipt-history";

test("receipt history includes the entire Turkey end day and filters completed receipts", () => {
  const where = receiptHistoryFilter({ from: "2026-12-01", to: "2026-12-04", status: "completed", q: "  001  " });
  assert.deepEqual(where.status, { in: ["COMPLETED", "APPROVED"] });
  const date = where.createdAt as { gte: Date; lt: Date };
  assert.equal(date.gte.toISOString(), "2026-11-30T21:00:00.000Z");
  assert.equal(date.lt.toISOString(), "2026-12-04T21:00:00.000Z");
  assert.match(JSON.stringify(where.OR), /sku/);
  assert.match(JSON.stringify(where.OR), /supplier/);
  assert.equal(receiptHistoryFilter({ from: "2026-02-30", to: "wrong" }).createdAt, undefined);
});
test("receipt history does not expose internal replay fingerprints and preserves signed differences", () => {
  assert.equal(receiptDocument({ id: "r", invoiceNumber: null, externalDocumentId: "MREQ:private" }), "r");
  assert.equal(receiptDocument({ id: "r", invoiceNumber: "F-1", externalDocumentId: null }), "F-1");
  assert.equal(receiptDifference(50, 60), 10);
  assert.equal(receiptDifference(60, 59), -1);
});
test("receipt detail authenticates before reads and cannot replay inventory writes", () => {
  const source = readFileSync(new URL("../app/warehouse/goods-receipts/[id]/page.tsx", import.meta.url), "utf8");
  assert.ok(source.indexOf('requirePermission("warehouse")') < source.indexOf("prisma.goodsReceipt.findUnique"));
  assert.match(source, /if \(!receipt\) notFound\(\)/);
  assert.doesNotMatch(source, /createGoodsReceipt|increaseStock|\.update\(|\.create\(|use server|<form/);
  assert.match(source, /item.expectedQuantity/);
});
