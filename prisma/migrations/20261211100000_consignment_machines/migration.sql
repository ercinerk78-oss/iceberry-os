-- CreateEnum
CREATE TYPE "MachineTechnicalStatus" AS ENUM ('WORKING', 'FAULTY', 'IN_REPAIR', 'OUT_OF_SERVICE', 'RETIRED');

-- CreateEnum
CREATE TYPE "MachineLocationType" AS ENUM ('HOTEL', 'WAREHOUSE', 'SERVICE', 'OTHER', 'IN_TRANSIT');

-- CreateEnum
CREATE TYPE "MachineTransferStatus" AS ENUM ('IN_TRANSIT', 'DELIVERED', 'CANCELLED');

-- CreateTable
CREATE TABLE "MachineAsset" (
    "id" TEXT NOT NULL,
    "assetCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "serialNumber" TEXT,
    "technicalStatus" "MachineTechnicalStatus" NOT NULL DEFAULT 'WORKING',
    "currentLocationType" "MachineLocationType" NOT NULL,
    "currentBranchId" TEXT,
    "currentWarehouseId" TEXT,
    "currentLocationLabel" TEXT NOT NULL,
    "currentLocationAddress" TEXT,
    "purchaseDate" TIMESTAMP(3),
    "warrantyUntil" TIMESTAMP(3),
    "commissionedAt" TIMESTAMP(3),
    "specifications" TEXT,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MachineAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineTransfer" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "fromLocation" JSONB NOT NULL,
    "toLocation" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "status" "MachineTransferStatus" NOT NULL DEFAULT 'IN_TRANSIT',
    "dispatchedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "createdById" TEXT NOT NULL,
    "confirmedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MachineTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachinePlacement" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "locationType" "MachineLocationType" NOT NULL,
    "branchId" TEXT,
    "warehouseId" TEXT,
    "locationLabel" TEXT NOT NULL,
    "locationAddress" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "transferId" TEXT,

    CONSTRAINT "MachinePlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineActivityLog" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MachineActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MachineAsset_assetCode_key" ON "MachineAsset"("assetCode");

-- CreateIndex
CREATE UNIQUE INDEX "MachineAsset_serialNumber_key" ON "MachineAsset"("serialNumber");

-- CreateIndex
CREATE INDEX "MachineAsset_currentLocationType_technicalStatus_idx" ON "MachineAsset"("currentLocationType", "technicalStatus");

-- CreateIndex
CREATE INDEX "MachineAsset_currentBranchId_idx" ON "MachineAsset"("currentBranchId");

-- CreateIndex
CREATE INDEX "MachineTransfer_machineId_createdAt_idx" ON "MachineTransfer"("machineId", "createdAt");

-- CreateIndex
CREATE INDEX "MachinePlacement_machineId_startedAt_idx" ON "MachinePlacement"("machineId", "startedAt");

-- CreateIndex
CREATE INDEX "MachineActivityLog_machineId_createdAt_idx" ON "MachineActivityLog"("machineId", "createdAt");

-- AddForeignKey
ALTER TABLE "MachineAsset" ADD CONSTRAINT "MachineAsset_currentBranchId_fkey" FOREIGN KEY ("currentBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineAsset" ADD CONSTRAINT "MachineAsset_currentWarehouseId_fkey" FOREIGN KEY ("currentWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineTransfer" ADD CONSTRAINT "MachineTransfer_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "MachineAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachinePlacement" ADD CONSTRAINT "MachinePlacement_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "MachineAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachinePlacement" ADD CONSTRAINT "MachinePlacement_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachinePlacement" ADD CONSTRAINT "MachinePlacement_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachinePlacement" ADD CONSTRAINT "MachinePlacement_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "MachineTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineActivityLog" ADD CONSTRAINT "MachineActivityLog_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "MachineAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE SEQUENCE "MachineAssetCodeSequence";
ALTER TABLE "MachineAsset" ADD CONSTRAINT "MachineAsset_code_format" CHECK ("assetCode" ~ '^ICB-MAK-[0-9]{3,9}$');
ALTER TABLE "MachineAsset" ADD CONSTRAINT "MachineAsset_serial_not_blank" CHECK ("serialNumber" IS NULL OR length(btrim("serialNumber")) > 0);
CREATE UNIQUE INDEX "MachineAsset_serial_normalized" ON "MachineAsset" (upper(btrim("serialNumber"))) WHERE "serialNumber" IS NOT NULL;
CREATE UNIQUE INDEX "MachineTransfer_one_open" ON "MachineTransfer" ("machineId") WHERE "status" = 'IN_TRANSIT';
CREATE UNIQUE INDEX "MachinePlacement_one_open" ON "MachinePlacement" ("machineId") WHERE "endedAt" IS NULL;
ALTER TABLE "MachinePlacement" ADD CONSTRAINT "MachinePlacement_dates" CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");
ALTER TABLE "MachineAsset" ADD CONSTRAINT "MachineAsset_location" CHECK (
  ("currentLocationType" = 'HOTEL' AND "currentBranchId" IS NOT NULL AND "currentWarehouseId" IS NULL) OR
  ("currentLocationType" = 'WAREHOUSE' AND "currentWarehouseId" IS NOT NULL AND "currentBranchId" IS NULL) OR
  ("currentLocationType" IN ('SERVICE','OTHER','IN_TRANSIT') AND "currentBranchId" IS NULL AND "currentWarehouseId" IS NULL));
ALTER TABLE "MachinePlacement" ADD CONSTRAINT "MachinePlacement_location" CHECK (
  ("locationType" = 'HOTEL' AND "branchId" IS NOT NULL AND "warehouseId" IS NULL) OR
  ("locationType" = 'WAREHOUSE' AND "warehouseId" IS NOT NULL AND "branchId" IS NULL) OR
  ("locationType" IN ('SERVICE','OTHER','IN_TRANSIT') AND "branchId" IS NULL AND "warehouseId" IS NULL));
CREATE FUNCTION "protect_machine_identity"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Machine history cannot be deleted'; END IF;
  IF NEW."assetCode" <> OLD."assetCode" THEN RAISE EXCEPTION 'Machine code is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "MachineAsset_identity" BEFORE UPDATE OR DELETE ON "MachineAsset" FOR EACH ROW EXECUTE FUNCTION "protect_machine_identity"();
CREATE FUNCTION "protect_machine_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Machine history cannot be deleted'; END IF;
  IF TG_TABLE_NAME = 'MachineActivityLog' THEN RAISE EXCEPTION 'Machine activity is append-only'; END IF;
  IF TG_TABLE_NAME = 'MachineTransfer' THEN
    IF OLD."status" <> 'IN_TRANSIT' THEN RAISE EXCEPTION 'Completed transfer is immutable'; END IF;
  END IF;
  IF TG_TABLE_NAME = 'MachinePlacement' THEN
    IF OLD."endedAt" IS NOT NULL THEN RAISE EXCEPTION 'Closed placement is immutable'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "MachineTransfer_history" BEFORE UPDATE OR DELETE ON "MachineTransfer" FOR EACH ROW EXECUTE FUNCTION "protect_machine_history"();
CREATE TRIGGER "MachinePlacement_history" BEFORE UPDATE OR DELETE ON "MachinePlacement" FOR EACH ROW EXECUTE FUNCTION "protect_machine_history"();
CREATE TRIGGER "MachineActivityLog_history" BEFORE UPDATE OR DELETE ON "MachineActivityLog" FOR EACH ROW EXECUTE FUNCTION "protect_machine_history"();
