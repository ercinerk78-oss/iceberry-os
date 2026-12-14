import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import { loadHealthV4Preview } from "./health-v4-sources";
test("November trial reads live draft targets for one month without writes or approval", async () => {
  let targetRevenue = 700000;
  const tx = {
    branch: { findFirst: async () => ({ id: "branch", branchName: "Afyon", openingDate: new Date("2025-01-01"), concept: "Cafe", conceptType: "CAFE" }) },
    branchRevenueRecord: { findMany: async ({ where }: { where: Prisma.BranchRevenueRecordWhereInput }) => {
      assert.equal(where.year, 2026); assert.equal(where.branchId, "branch");
      assert.deepEqual(where.month, { in: [11] });
      assert.deepEqual(where.status, { in: ["DRAFT", "SUBMITTED", "APPROVED", "LOCKED"] });
      assert.equal(where.approvedAt, undefined);
      return [{ id: "november", month: 11, grossRevenue: 490590, targetRevenue, currency: "TRY" }];
    } },
    auditAssignment: { findMany: async () => [] },
    shipment: { findMany: async ({ where }: { where: Prisma.ShipmentWhereInput }) => {
      assert.equal((where.deliveredAt as Prisma.DateTimeFilter).gte?.toString(), new Date("2026-11-01T00:00:00+03:00").toString());
      assert.equal((where.deliveredAt as Prisma.DateTimeFilter).lt?.toString(), new Date("2026-12-01T00:00:00+03:00").toString());
      return [];
    } },
    returnRequest: { findMany: async () => [] },
  } as unknown as Prisma.TransactionClient;
  const first = await loadHealthV4Preview(tx, "branch", "2026-11", null, new Date("2026-12-14"));
  assert.equal(first.results.find(r => r.code === "REVENUE")?.score, 70.08);
  assert.equal(first.period.trial, true);
  assert.deepEqual(first.results.find(r => r.code === "REVENUE")?.sourceRecordIds, ["november"]);
  targetRevenue = 1000000;
  const next = await loadHealthV4Preview(tx, "branch", "2026-11", null, new Date("2026-12-14"));
  assert.equal(next.results.find(r => r.code === "REVENUE")?.score, 49.06);
  assert.equal(next.summary.rawScore, null);
});

test("prelaunch trials load real branch only without querying future finance or supply", async () => {
  const tx = { branch: { findFirst: async () => ({ id: "branch", branchName: "Şube", openingDate: null, concept: null, conceptType: null }) } } as unknown as Prisma.TransactionClient;
  const row = await loadHealthV4Preview(tx, "branch", "2027-01", null, new Date("2026-12-01T09:00:00Z"));
  assert.equal(row.period.trial, true);
  assert.equal(row.results.length, 10);
  assert.ok(row.results.every(result => result.score === null));
  assert.equal(row.summary.rawScore, null);
  assert.equal(row.results.find(result => result.code === "SUPPLY")!.rawInputSnapshot.expectedRatio, 27);
});

test("hotel cannot enter health calculation through a direct branch id", async () => {
  const tx = { branch: { findFirst: async () => ({ id: "hotel", branchName: "TUI BLUE Palm Garden Şubesi", openingDate: null, concept: "CAFE", conceptType: "CAFE" }) } } as unknown as Prisma.TransactionClient;
  await assert.rejects(() => loadHealthV4Preview(tx, "hotel", "2027-01", null, new Date("2026-12-01")), /değerlendirme dışındadır/);
});

test("preview rereads approved OS data, preserves source IDs and never writes a score or financial record", async () => {
  let grossRevenue = 720000;
  const branchId = "branch";
  const calls: string[] = [];
  const tx = {
    branch: { findFirst: async ({ where }: { where: { id: string } }) => {
      assert.equal(where.id, branchId);
      return { id: branchId, branchName: "Şube", openingDate: new Date("2025-01-01"), concept: "Cafe", conceptType: "CAFE" };
    } },
    branchRevenueRecord: { findMany: async ({ where }: { where: Prisma.BranchRevenueRecordWhereInput }) => {
      assert.equal(where.branchId, branchId);
      assert.deepEqual(where.status, { in: ["APPROVED", "LOCKED"] });
      assert.ok(where.approvedAt);
      assert.equal((where.approvedAt as Prisma.DateTimeFilter).lt?.toString(), new Date("2027-03-02T10:00:00+03:00").toString());
      calls.push(where.year ? "monthly" : "supplyRevenue");
      assert.deepEqual(where.month, { in: [1, 2] });
      return [{ id: "revenue", month: 1, grossRevenue, targetRevenue: 800000, currency: "TRY" }, { id: "revenue2", month: 2, grossRevenue, targetRevenue: 800000, currency: "TRY" }];
    } },
    auditAssignment: { findMany: async ({ where }: { where: Prisma.AuditAssignmentWhereInput }) => {
      assert.equal(where.branchId, branchId); assert.equal(where.auditType, "REMOTE_AUDIT");
      assert.deepEqual(where.status, { not: "CANCELLED" });
      assert.equal((where.dueAt as Prisma.DateTimeFilter).lt?.toString(), new Date("2027-03-01T00:00:00+03:00").toString());
      assert.equal((where.dueAt as Prisma.DateTimeFilter).gte?.toString(), new Date("2027-01-01T00:00:00+03:00").toString());
      calls.push("portal"); return [];
    } },
    royaltyAccrual: { findMany: async ({ where, include }: { where: Prisma.RoyaltyAccrualWhereInput; include: Prisma.RoyaltyAccrualInclude }) => {
      assert.equal(where.branchId, branchId); assert.ok(where.approvedAt); assert.ok(include.paymentAllocations);
      calls.push("royalty"); return [];
    } },
    shipment: { findMany: async ({ where, select }: { where: Prisma.ShipmentWhereInput; select: Prisma.ShipmentSelect }) => {
      assert.equal(where.status, "DELIVERED"); assert.ok(where.deliveredAt);
      assert.equal((where.order as Prisma.FranchiseOrderWhereInput).branchId, branchId);
      assert.equal((where.order as Prisma.FranchiseOrderWhereInput).orderType, "FRANCHISE_SALE");
      assert.ok(select.items);
      calls.push("shipment"); return [{ id: "shipment", order: { currency: "TRY" }, items: [{ id: "line", deliveredQuantity: 1, shippedQuantity: 1, orderItem: { quantity: 1, lineTotal: 388800 } }] }];
    } },
    returnRequest: { findMany: async ({ where }: { where: Prisma.ReturnRequestWhereInput }) => {
      assert.equal(where.status, "COMPLETED"); assert.ok(where.completedAt);
      calls.push("returns"); return [];
    } },
  } as unknown as Prisma.TransactionClient;
  const now = new Date("2027-03-02T10:00:00+03:00");
  const first = await loadHealthV4Preview(tx, branchId, "2027-01", null, now);
  assert.equal(first.results.find(result => result.code === "REVENUE")!.score, 90);
  assert.deepEqual(first.results.find(result => result.code === "REVENUE")!.sourceRecordIds, ["revenue", "revenue2"]);
  assert.equal(first.results.find(result => result.code === "SUPPLY")!.rawInputSnapshot.expectedRatio, 27);
  assert.equal(first.results.find(result => result.code === "SUPPLY")!.rawInputSnapshot.taxBasis, "VAT_INCLUDED");
  assert.equal(first.results.find(result => result.code === "SUPPLY")!.rawInputSnapshot.expectedAmount, "388800");
  assert.equal(first.results.find(result => result.code === "SUPPLY")!.rawInputSnapshot.testScore, 100);
  assert.equal(first.summary.rawScore, null); assert.equal(first.summary.finalizable, false);
  assert.equal(first.results.length, 10);
  grossRevenue = 800000;
  const second = await loadHealthV4Preview(tx, branchId, "2027-01", null, now);
  assert.equal(second.results.find(result => result.code === "REVENUE")!.score, 100);
  assert.equal(first.results.find(result => result.code === "REVENUE")!.score, 90);
  assert.equal(second.testMode, true);
  assert.deepEqual(new Set(calls), new Set(["monthly", "portal", "shipment", "returns"]));
  assert.equal(first.results.find(result => result.code === "FINANCE")!.score, null);
  assert.equal(first.results.find(result => result.code === "FINANCE")!.method, "4.2-finance-manual-accounting-70-30");
  // The fixture has no snapshot, task, notification, ledger or write methods.
});
