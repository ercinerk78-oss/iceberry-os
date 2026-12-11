import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateMachineFile, attachmentInScope } from "./file-domain";
import { alertConfigSchema, defaultMachineAlerts, machineAlertConditions } from "./alert-domain";
import { validMachineCron } from "./alert-service";
import { requirePrivateMachineStorage } from "./file-service";
import { storeMachineFileBatch } from "./file-storage";
import type { StorageService } from "@/lib/storage/types";

test("file batches clean partial uploads on storage or database failure and retain successful private files", async () => {
  const file = new File(["%PDF-1.4\nTest"], "report.pdf", { type: "application/pdf" });
  const removed: string[] = [];
  let writes = 0, committed = 0;
  const storage: StorageService = { async save() { writes++; return { fileName: "report.pdf", filePath: `https://test.private.blob.vercel-storage.com/${writes}.pdf` }; }, async read() { return Buffer.alloc(0); }, async remove(path) { removed.push(path); } };
  await storeMachineFileBatch([file], "store_test", storage, async saved => { committed++; assert.equal(saved[0].sha256.length,64); }, () => {});
  assert.equal(committed,1); assert.equal(removed.length,0);
  await assert.rejects(() => storeMachineFileBatch([file], "store_test", storage, async () => { throw new Error("DB unavailable"); }, () => {}));
  assert.equal(removed.length,1);
  await assert.rejects(() => storeMachineFileBatch([file], "store_other", storage, async () => { committed++; }, () => {}));
  assert.equal(committed,1); assert.equal(removed.length,2);
  const failSecond: StorageService = { ...storage, async save() { if (writes++ > 3) throw new Error("Storage unavailable"); return { fileName: "report.pdf", filePath: "https://test.private.blob.vercel-storage.com/partial.pdf" }; } };
  writes=3;
  await assert.rejects(() => storeMachineFileBatch([file,file], "store_test", failSecond, async () => { committed++; }, () => {}));
  assert.ok(removed.some(path=>path.endsWith("partial.pdf")));
  const before = writes;
  await assert.rejects(() => storeMachineFileBatch([new File(["bad"],"fake.pdf")], "store_test", storage, async () => {}, () => {}));
  assert.equal(writes,before);
});

test("machine cron denies missing, short and wrong secrets", () => {
  const secret = "x".repeat(32);
  assert.equal(validMachineCron(null, secret), false);
  assert.equal(validMachineCron("Bearer wrong", secret), false);
  assert.equal(validMachineCron(`Bearer ${secret}`, secret), true);
  assert.equal(validMachineCron("Bearer abc", "abc"), false);
});
test("machine files fail closed when only public production storage is configured", () => {
  const keys = ["BLOB_PRIVATE_STORE_ID", "BLOB_STORE_ID", "BLOB_READ_WRITE_TOKEN", "VERCEL_ENV"] as const;
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    assert.equal(requirePrivateMachineStorage(), undefined);
    process.env.VERCEL_ENV = "production";
    assert.throws(() => requirePrivateMachineStorage());
    process.env.BLOB_STORE_ID = "store_public";
    assert.throws(() => requirePrivateMachineStorage());
    process.env.BLOB_PRIVATE_STORE_ID = "store_testprivate";
    assert.equal(requirePrivateMachineStorage(), "store_testprivate");
  } finally { for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } }
});

test("machine files require matching signature, extension and MIME, with bounded nonempty content", async () => {
  const pdf = new File(["%PDF-1.4\nTest"], "rapor.pdf", { type: "application/pdf" });
  const good = await validateMachineFile(pdf);
  assert.equal(good.mimeType, "application/pdf"); assert.equal(good.sha256.length, 64);
  for (const file of [new File(["<script>bad</script>"], "photo.jpg", { type: "image/jpeg" }), new File(["%PDF-1.4"], "file.exe"), new File(["%PDF-1.4"], "photo.png", { type: "image/png" }), new File([], "empty.pdf")]) await assert.rejects(() => validateMachineFile(file));
  await assert.rejects(() => validateMachineFile(new File([new Uint8Array(10485761)], "large.pdf")));
});
test("machine attachment scope excludes other hotels and general documents from assigned managers", () => {
  assert.equal(attachmentInScope({ faultId: null, fault: null }, null), true);
  assert.equal(attachmentInScope({ faultId: null, fault: null }, ["a"]), false);
  assert.equal(attachmentInScope({ faultId: "f", fault: { branchIdAtFault: "a" } }, ["a"]), true);
  assert.equal(attachmentInScope({ faultId: "f", fault: { branchIdAtFault: "b" } }, ["a"]), false);
});
const now = new Date("2026-12-11T12:00:00Z");
const machine = { id: "m", assetCode: "ICB-MAK-001", currentBranchId: "hotel-a", currentLocationType: "SERVICE", warrantyUntil: new Date("2026-12-21T12:00:00Z"),
  faults: [{ id: "f", status: "OPEN", reportedAt: new Date("2026-12-08T12:00:00Z"), branchIdAtFault: "hotel-a", categoryName: "Soğutma" }],
  transfers: [{ id: "t", dispatchedAt: new Date("2026-12-10T12:00:00Z") }], placements: [{ id: "p", startedAt: new Date("2026-12-04T12:00:00Z") }] };
test("machine alert thresholds include exact boundary, preserve deterministic event keys and resolve completed faults", () => {
  const alerts = machineAlertConditions(machine, defaultMachineAlerts, null, now);
  assert.equal(alerts.length, 5); assert.equal(new Set(alerts.map(a => a.key)).size, 5);
  assert.deepEqual(alerts, machineAlertConditions(machine, defaultMachineAlerts, null, now));
  assert.equal(machineAlertConditions({ ...machine, faults: [{ ...machine.faults[0], status: "CLOSED" }] }, defaultMachineAlerts, null, now).length, 3);
  assert.equal(machineAlertConditions(machine, { ...defaultMachineAlerts, faultDays: 4, transferHours: 25, serviceDays: 8, warrantyDays: 5 }, null, now).length, 1);
});
test("machine alerts never disclose another hotel's faults and expired warranty does not look upcoming", () => {
  assert.equal(machineAlertConditions(machine, defaultMachineAlerts, ["hotel-b"], now).length, 0);
  const visible = machineAlertConditions({ ...machine, faults: [{ ...machine.faults[0], branchIdAtFault: "hotel-b" }], warrantyUntil: new Date("2026-12-01") }, defaultMachineAlerts, ["hotel-a"], now);
  assert.ok(visible.every(a => !a.key.includes("fault:") && !a.key.includes("aged:") && !a.key.includes("warranty:")));
  assert.equal(alertConfigSchema.safeParse({ ...defaultMachineAlerts, transferHours: 0 }).success, false);
});
test("private upload, protected read, cron auth and deduplication are enforced at server boundaries", () => {
  const upload = readFileSync("src/lib/machines/file-service.ts", "utf8");
  assert.ok(upload.indexOf("await machineContext(true)") < upload.indexOf("await storeMachineFileBatch"));
  assert.ok(upload.indexOf("requirePrivateMachineStorage();") < upload.indexOf("await storeMachineFileBatch"));
  const batch = readFileSync("src/lib/machines/file-storage.ts", "utf8");
  assert.ok(batch.includes("validatedPrivateBlobUrl(file.filePath, privateStore)")); assert.ok(batch.includes("storage.remove(file.filePath)"));
  const route = readFileSync("src/app/api/machines/attachments/[id]/route.ts", "utf8");
  assert.ok(route.indexOf('apiAuthorization("machines.view")') < route.indexOf("storage.read"));
  assert.ok(route.includes("attachmentInScope(file, branchIds)")); assert.ok(route.includes("data.length !== file.size"));
  const cron = readFileSync("src/app/api/cron/machine-alerts/route.ts", "utf8");
  assert.ok(cron.indexOf("validMachineCron(") < cron.indexOf("await sweepMachineAlerts()"));
  const service = readFileSync("src/lib/machines/alert-service.ts", "utf8");
  assert.ok(service.includes("timingSafeEqual")); assert.ok(service.includes("dedupeKey: item.dedupeKey")); assert.ok(service.includes('status: "RESOLVED"'));
});
