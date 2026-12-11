CREATE TYPE "MachineFaultStatus" AS ENUM ('OPEN', 'WAITING_FOR_SERVICE', 'IN_REPAIR', 'REPAIRED', 'CLOSED');
CREATE TYPE "MachineServiceKind" AS ENUM ('FAULT', 'MAINTENANCE');
CREATE TYPE "MachineFaultSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "MachineRepairOutcome" AS ENUM ('REPAIRED', 'UNREPAIRABLE');
CREATE TABLE "MachineFaultCategory" (
 "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "isActive" BOOLEAN NOT NULL DEFAULT true,
 "version" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MachineFaultCategory_name_key" ON "MachineFaultCategory"("name");
CREATE TABLE "MachineFault" (
 "id" TEXT NOT NULL PRIMARY KEY, "machineId" TEXT NOT NULL,
 "kind" "MachineServiceKind" NOT NULL DEFAULT 'FAULT', "categoryId" TEXT NOT NULL, "categoryName" TEXT NOT NULL,
 "severity" "MachineFaultSeverity" NOT NULL, "description" TEXT NOT NULL, "locationAtFault" JSONB NOT NULL, "branchIdAtFault" TEXT,
 "reportedAt" TIMESTAMP(3) NOT NULL, "lastEventAt" TIMESTAMP(3) NOT NULL, "stopsOperation" BOOLEAN NOT NULL DEFAULT true,
 "status" "MachineFaultStatus" NOT NULL DEFAULT 'OPEN', "repairStartedAt" TIMESTAMP(3), "repairedAt" TIMESTAMP(3), "closedAt" TIMESTAMP(3),
 "outcome" "MachineRepairOutcome", "workPerformed" TEXT, "replacedParts" TEXT, "repairNotes" TEXT, "serviceProvider" TEXT,
 "repairCost" DECIMAL(14,2), "currency" TEXT NOT NULL DEFAULT 'TRY', "createdById" TEXT NOT NULL, "closedById" TEXT,
 "version" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MachineFault_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "MachineAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "MachineFault_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "MachineFaultCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "MachineFault_machineId_reportedAt_idx" ON "MachineFault"("machineId", "reportedAt");
CREATE INDEX "MachineFault_status_reportedAt_idx" ON "MachineFault"("status", "reportedAt");
CREATE INDEX "MachineFault_branchIdAtFault_idx" ON "MachineFault"("branchIdAtFault");
-- Service integrity and default categories (also applied by the local sandbox).
CREATE UNIQUE INDEX "MachineFaultCategory_name_normalized" ON "MachineFaultCategory"(lower(btrim("name")));
ALTER TABLE "MachineFault" ADD CONSTRAINT "MachineFault_dates" CHECK ("lastEventAt" >= "reportedAt" AND ("repairStartedAt" IS NULL OR "repairStartedAt" >= "reportedAt") AND ("repairedAt" IS NULL OR "repairedAt" >= COALESCE("repairStartedAt", "reportedAt")) AND ("closedAt" IS NULL OR "closedAt" >= COALESCE("repairedAt", "repairStartedAt", "reportedAt")));
ALTER TABLE "MachineFault" ADD CONSTRAINT "MachineFault_cost" CHECK ("repairCost" IS NULL OR "repairCost" >= 0);
ALTER TABLE "MachineFault" ADD CONSTRAINT "MachineFault_completion" CHECK (
 ("status" NOT IN ('REPAIRED','CLOSED') OR ("outcome" IS NOT NULL AND "workPerformed" IS NOT NULL AND length(btrim("workPerformed")) > 0 AND "serviceProvider" IS NOT NULL AND length(btrim("serviceProvider")) > 0)) AND
 ("status" <> 'REPAIRED' OR ("outcome" = 'REPAIRED' AND "repairedAt" IS NOT NULL)) AND
 ("status" <> 'CLOSED' OR ("closedAt" IS NOT NULL AND "closedById" IS NOT NULL AND ("outcome" <> 'REPAIRED' OR "repairedAt" IS NOT NULL))));
CREATE FUNCTION "protect_machine_fault_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Machine service history cannot be deleted'; END IF;
 IF OLD."status" = 'CLOSED' THEN RAISE EXCEPTION 'Closed service record is immutable'; END IF;
 IF NEW."machineId" <> OLD."machineId" OR NEW."reportedAt" <> OLD."reportedAt" OR NEW."locationAtFault" <> OLD."locationAtFault" OR NEW."createdById" <> OLD."createdById" OR NEW."categoryId" <> OLD."categoryId" OR NEW."categoryName" <> OLD."categoryName" OR NEW."kind" <> OLD."kind" OR NEW."severity" <> OLD."severity" OR NEW."description" <> OLD."description" OR NEW."stopsOperation" <> OLD."stopsOperation" OR NEW."branchIdAtFault" IS DISTINCT FROM OLD."branchIdAtFault" THEN
  RAISE EXCEPTION 'Service report identity and location are immutable';
 END IF;
 IF NEW."lastEventAt" < OLD."lastEventAt" THEN RAISE EXCEPTION 'Service chronology cannot move backwards'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "MachineFault_history" BEFORE UPDATE OR DELETE ON "MachineFault" FOR EACH ROW EXECUTE FUNCTION "protect_machine_fault_history"();
INSERT INTO "MachineFaultCategory" ("id", "name", "updatedAt") VALUES
 ('machine-cooling', 'Soğutma problemi', CURRENT_TIMESTAMP),
 ('machine-electrical', 'Elektrik / elektronik arıza', CURRENT_TIMESTAMP),
 ('machine-motor', 'Motor / kompresör arızası', CURRENT_TIMESTAMP),
 ('machine-mechanical', 'Mekanik problem', CURRENT_TIMESTAMP),
 ('machine-user-error', 'Kullanıcı hatası', CURRENT_TIMESTAMP),
 ('machine-maintenance', 'Genel bakım ihtiyacı', CURRENT_TIMESTAMP),
 ('machine-other', 'Diğer', CURRENT_TIMESTAMP);
