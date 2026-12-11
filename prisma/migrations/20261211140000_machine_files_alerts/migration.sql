-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "dedupeKey" TEXT;

-- CreateTable
CREATE TABLE "MachineAttachment" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "faultId" TEXT,
    "originalName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MachineAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineAlertConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "faultDays" INTEGER NOT NULL DEFAULT 3,
    "transferHours" INTEGER NOT NULL DEFAULT 24,
    "serviceDays" INTEGER NOT NULL DEFAULT 7,
    "warrantyDays" INTEGER NOT NULL DEFAULT 30,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MachineAlertConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MachineAttachment_machineId_createdAt_idx" ON "MachineAttachment"("machineId", "createdAt");

-- CreateIndex
CREATE INDEX "MachineAttachment_faultId_idx" ON "MachineAttachment"("faultId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- AddForeignKey
ALTER TABLE "MachineAttachment" ADD CONSTRAINT "MachineAttachment_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "MachineAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineAttachment" ADD CONSTRAINT "MachineAttachment_faultId_fkey" FOREIGN KEY ("faultId") REFERENCES "MachineFault"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Machine file and alert integrity (also used by the local sandbox).
ALTER TABLE "MachineAttachment" ADD CONSTRAINT "MachineAttachment_size" CHECK ("size" > 0 AND "size" <= 10485760);
ALTER TABLE "MachineAttachment" ADD CONSTRAINT "MachineAttachment_sha256" CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "MachineAlertConfig" ADD CONSTRAINT "MachineAlertConfig_bounds" CHECK ("id" = 'default' AND "faultDays" BETWEEN 1 AND 365 AND "transferHours" BETWEEN 1 AND 720 AND "serviceDays" BETWEEN 1 AND 365 AND "warrantyDays" BETWEEN 1 AND 365);
CREATE FUNCTION "protect_machine_attachment"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Machine attachments are append-only'; END IF;
 IF NEW."faultId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "MachineFault" WHERE "id"=NEW."faultId" AND "machineId"=NEW."machineId") THEN RAISE EXCEPTION 'Attachment fault belongs to another machine'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "MachineAttachment_history" BEFORE INSERT OR UPDATE OR DELETE ON "MachineAttachment" FOR EACH ROW EXECUTE FUNCTION "protect_machine_attachment"();
