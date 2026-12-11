import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { machineSchema, locationSchema, transitionAllowed, machineAccess, isMachineHotel } from "./domain";
import { ROLE_PERMISSIONS } from "@/lib/permissions";

test("machine location and technical condition remain independent and import does not allow in-transit creation", () => {
  const value = { name: "Yoğurt makinesi", brand: "Test", model: "A1", technicalStatus: "FAULTY", location: { type: "HOTEL", branchId: "existing-hotel" } };
  assert.ok(machineSchema.safeParse(value).success);
  assert.equal(machineSchema.parse({ ...value, assetCode: "icb-mak-001", serialNumber: " ser-01 " }).serialNumber, "SER-01");
  for (const location of [{type:"HOTEL"},{type:"WAREHOUSE",branchId:"x"},{type:"SERVICE"},{type:"IN_TRANSIT"},{type:"OTHER",label:"x",warehouseId:"bad"}]) assert.equal(locationSchema.safeParse(location).success,false);
  assert.equal(machineSchema.safeParse({...value,purchaseDate:"2026-02-30"}).success,false);
});
test("transfers reject concurrent versions, duplicate open transfers and retired machines", () => {
  assert.doesNotThrow(()=>transitionAllowed({version:2,technicalStatus:"FAULTY"},2,false,"START"));
  assert.throws(()=>transitionAllowed({version:2,technicalStatus:"WORKING"},1,false,"START"));
  assert.throws(()=>transitionAllowed({version:2,technicalStatus:"WORKING"},2,true,"START"));
  for (const command of ["DELIVER","CANCEL"]) assert.throws(()=>transitionAllowed({version:2,technicalStatus:"WORKING"},2,false,command));
  assert.throws(()=>transitionAllowed({version:2,technicalStatus:"RETIRED"},2,false,"START"));
  assert.throws(()=>transitionAllowed({version:2,technicalStatus:"WORKING"},2,true,"STATUS"));
});
test("warehouse manages, central management defaults read-only, branch accounts are denied", () => {
  assert.equal(machineAccess("WAREHOUSE_MANAGER",ROLE_PERMISSIONS.WAREHOUSE_MANAGER).manage,true);
  for (const role of ["GENERAL_MANAGER","OPERATIONS_MANAGER"] as const) {
    assert.equal(machineAccess(role,ROLE_PERMISSIONS[role]).view,true);
    assert.equal(machineAccess(role,ROLE_PERMISSIONS[role]).manage,false);
  }
  assert.equal(machineAccess("BRANCH_OWNER",["machines.view","machines.manage"]).view,false);
  assert.equal(machineAccess("FRANCHISE_MANAGER",["machines.view"]).scoped,true);
  assert.equal(machineAccess("MUHASEBE",["machines.view","machines.manage"]).manage,false);
  assert.equal(isMachineHotel({branchName:"Otel",concept:"CAFE",conceptRelation:{code:"HOTEL"}}),true);
  assert.equal(isMachineHotel({branchName:"Ambassador Plaza Hotel Şubesi",concept:"CAFE"}),true);
});
test("machine writes do not touch sales stock or invoices and use atomic history and version checks", () => {
  const service=readFileSync("src/lib/machines/service.ts","utf8");
  assert.ok(service.includes("Prisma.TransactionIsolationLevel.Serializable"));
  assert.ok(service.includes("FOR UPDATE"));
  assert.ok(service.includes("version: input.version"));
  assert.ok(service.includes("machineActivityLog.create"));
  assert.ok(!/\.(warehouseStock|stockMovement|franchiseOrder|shipment|parasutInvoice)\./.test(service));
  const sql=readFileSync("prisma/migrations/20261211100000_consignment_machines/migration.sql","utf8");
  assert.ok(sql.includes('"MachineTransfer_one_open"'));
  assert.ok(sql.includes('"MachinePlacement_one_open"'));
  assert.ok(!/DROP TABLE|DELETE FROM|TRUNCATE/i.test(sql));
});
