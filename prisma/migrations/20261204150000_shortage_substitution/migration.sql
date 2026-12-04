BEGIN;
CREATE TABLE "ShortageSubstitution" (
  "id" TEXT PRIMARY KEY,
  "sourceItemId" TEXT NOT NULL REFERENCES "FranchiseOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "replacementItemId" TEXT NOT NULL REFERENCES "FranchiseOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "sourceQuantity" DOUBLE PRECISION NOT NULL CHECK ("sourceQuantity" > 0 AND "sourceQuantity" < 'Infinity'::float8),
  "replacementQuantity" DOUBLE PRECISION NOT NULL CHECK ("replacementQuantity" > 0 AND "replacementQuantity" < 'Infinity'::float8),
  "status" TEXT NOT NULL DEFAULT 'WAITING' CHECK ("status" IN ('WAITING', 'COMPLETED', 'CANCELLED')),
  "note" TEXT NOT NULL, "createdById" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3), "completedById" TEXT, "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK ("sourceItemId" <> "replacementItemId")
);
CREATE INDEX "ShortageSubstitution_sourceItemId_status_idx" ON "ShortageSubstitution"("sourceItemId", "status");
CREATE INDEX "ShortageSubstitution_replacementItemId_status_idx" ON "ShortageSubstitution"("replacementItemId", "status");
CREATE UNIQUE INDEX "ShortageSubstitution_active_source_key" ON "ShortageSubstitution"("sourceItemId") WHERE "status" IN ('WAITING', 'COMPLETED');
CREATE UNIQUE INDEX "ShortageSubstitution_active_replacement_key" ON "ShortageSubstitution"("replacementItemId") WHERE "status" IN ('WAITING', 'COMPLETED');
ALTER TABLE "ShortageSubstitution" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ShortageSubstitution" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON TABLE "ShortageSubstitution" FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON TABLE "ShortageSubstitution" FROM authenticated; END IF;
END $$;
COMMIT;
