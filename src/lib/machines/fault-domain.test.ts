import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assertNoFaultConflict, newFaultSchema, serviceStatistics, technicalStatusAfterService, turkishServiceTime, updateFaultSchema, validateFaultTransition } from "./fault-domain";

test("machine service validates required repair outcome, provider, decimal cost and date", () => {
  const report = { machineId: "m", machineVersion: 1, kind: "FAULT", categoryId: "cooling", severity: "CRITICAL", description: "Soğutmuyor", reportedAt: "2026-12-11T09:00:00Z", stopsOperation: true };
  assert.ok(newFaultSchema.safeParse(report).success);
  assert.equal(newFaultSchema.safeParse({ ...report, machineVersion: -1 }).success, false);
  const close = { faultId: "f", version: 1, status: "CLOSED", occurredAt: report.reportedAt, reason: "Onarım tamamlandı", outcome: "REPAIRED", serviceProvider: "Test Servis", workPerformed: "Motor değiştirildi", repairCost: "1234.50" };
  assert.ok(updateFaultSchema.safeParse(close).success);
  for (const cost of ["-1", "1.001", "NaN", "1e5", "1000000000000"]) assert.equal(updateFaultSchema.safeParse({ ...close, repairCost: cost }).success, false);
  assert.equal(updateFaultSchema.safeParse({ ...close, serviceProvider: "" }).success, false);
  assert.equal(updateFaultSchema.safeParse({ ...close, status: "REPAIRED", outcome: "UNREPAIRABLE" }).success, false);
});
test("closing one of multiple faults never makes a blocked machine working", () => {
  const active = { status: "OPEN", stopsOperation: true, severity: "HIGH" };
  assert.equal(technicalStatusAfterService("IN_REPAIR", [active], "REPAIRED"), "FAULTY");
  assert.equal(technicalStatusAfterService("FAULTY", [{ ...active, status: "IN_REPAIR" }], "REPAIRED"), "IN_REPAIR");
  assert.equal(technicalStatusAfterService("FAULTY", [], "REPAIRED"), "WORKING");
  assert.equal(technicalStatusAfterService("FAULTY", [], "UNREPAIRABLE"), "OUT_OF_SERVICE");
  assert.equal(technicalStatusAfterService("RETIRED", [], "REPAIRED"), "RETIRED");
  assert.equal(technicalStatusAfterService("OUT_OF_SERVICE", []), "OUT_OF_SERVICE");
  assert.equal(technicalStatusAfterService("WORKING", [{ ...active, stopsOperation: false, severity: "LOW" }]), "WORKING");
});
test("manual status changes cannot bypass active critical faults or retire open work", () => {
  const fault = { status: "OPEN", stopsOperation: false, severity: "CRITICAL" };
  assert.throws(() => assertNoFaultConflict("WORKING", [fault]));
  assert.throws(() => assertNoFaultConflict("RETIRED", [fault]));
  assert.throws(() => assertNoFaultConflict("RETIRED", [{ ...fault, status: "REPAIRED" }]));
  assert.doesNotThrow(() => assertNoFaultConflict("OUT_OF_SERVICE", [fault]));
  assert.doesNotThrow(() => assertNoFaultConflict("WORKING", []));
});
test("service stages are forward only and closed records cannot reopen", () => {
  assert.doesNotThrow(() => validateFaultTransition("OPEN", "CLOSED"));
  assert.doesNotThrow(() => validateFaultTransition("IN_REPAIR", "REPAIRED"));
  assert.doesNotThrow(() => validateFaultTransition("REPAIRED", "CLOSED"));
  for (const [a, b] of [["CLOSED", "OPEN"], ["REPAIRED", "IN_REPAIR"], ["IN_REPAIR", "WAITING_FOR_SERVICE"], ["OPEN", "OPEN"]]) assert.throws(() => validateFaultTransition(a, b));
});
test("overlapping machine outages are counted once and maintenance is not a repeated fault", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  const make = (start: string, stop: string | null, kind = "FAULT") => ({ kind, categoryId: "cooling", reportedAt: new Date(start), repairedAt: stop ? new Date(stop) : null, stopsOperation: true, status: stop ? "CLOSED" : "OPEN" });
  const stats = serviceStatistics([make("2026-12-11T08:00:00Z", "2026-12-11T10:00:00Z"), make("2026-12-11T09:00:00Z", "2026-12-11T11:00:00Z"), make("2026-12-11T10:00:00Z", null, "MAINTENANCE")], now);
  assert.equal(stats.downtimeHours, 4);
  assert.equal(stats.total, 2); assert.equal(stats.maintenance, 1); assert.equal(stats.active, 1);
  assert.deepEqual(stats.repeatCategories, [["cooling", 2]]);
  assert.equal(stats.lastRepair?.toISOString(), "2026-12-11T11:00:00.000Z");
  assert.equal(serviceStatistics([], now).downtimeHours, 0);
});
test("service times use Turkey offset and malformed input never throws", () => {
  assert.equal(turkishServiceTime("2026-12-11T15:30"), "2026-12-11T12:30:00.000Z");
  for (const value of ["", "invalid", "2026-99-99T77:00", "2026-02-30T12:00"]) assert.equal(turkishServiceTime(value), null);
});
test("service writes share machine locks, require permissions and never write stock, sales or finance", () => {
  const service = readFileSync("src/lib/machines/fault-service.ts", "utf8");
  assert.ok(service.includes("machineContext(true)"));
  assert.ok(service.includes("FOR UPDATE"));
  assert.ok(service.includes("Serializable"));
  assert.ok(service.includes("machineActivityLog.create"));
  assert.ok(service.includes("branchIdAtFault: placement.branchId"));
  assert.ok(service.includes('fault.status !== "REPAIRED" ? input.outcome : undefined'));
  assert.ok(service.includes('entityType: "MachineFaultCategory"'));
  assert.ok(!/\.(warehouseStock|stockMovement|franchiseOrder|shipment|parasutInvoice)\./.test(service));
  const sql = readFileSync("prisma/migrations/20261211120000_machine_faults/migration.sql", "utf8");
  assert.ok(!/DROP TABLE|DELETE FROM|TRUNCATE/i.test(sql));
  assert.ok(sql.includes("Closed service record is immutable"));
});
test("rejected machine service and status forms preserve entered fields", () => {
  for (const path of ["src/components/machines/machine-service-forms.tsx", "src/components/machines/machine-forms.tsx"]) {
    const source = readFileSync(path, "utf8");
    assert.ok(source.includes("event.preventDefault(); const form = new FormData(event.currentTarget)"));
    assert.ok(source.includes("startTransition(() => { void submit(form); })"));
    assert.ok(source.includes("turkishServiceTime"));
  }
  const service = readFileSync("src/lib/machines/service.ts", "utf8");
  assert.ok(service.includes('input.technicalStatus === "RETIRED" ? { not: "CLOSED" }'));
});
