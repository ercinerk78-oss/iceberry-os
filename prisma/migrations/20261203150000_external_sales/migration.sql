BEGIN;
CREATE TABLE "SalesCustomer" (
  "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "phone" TEXT, "email" TEXT,
  "taxNumber" TEXT, "taxOffice" TEXT, "address" TEXT, "city" TEXT, "district" TEXT,
  "parasutContactId" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "SalesCustomer_taxNumber_key" ON "SalesCustomer"("taxNumber");
CREATE UNIQUE INDEX "SalesCustomer_parasutContactId_key" ON "SalesCustomer"("parasutContactId");
CREATE INDEX "SalesCustomer_isActive_name_idx" ON "SalesCustomer"("isActive", "name");
ALTER TABLE "FranchiseOrder"
  ADD COLUMN "salesCustomerId" TEXT,
  ADD COLUMN "salesCustomerSnapshot" JSONB,
  ADD COLUMN "salesPaymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
  ADD CONSTRAINT "FranchiseOrder_salesCustomerId_fkey" FOREIGN KEY ("salesCustomerId") REFERENCES "SalesCustomer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "FranchiseOrder_salesCustomerId_createdAt_idx" ON "FranchiseOrder"("salesCustomerId", "createdAt");
ALTER TABLE "FranchiseOrderItem" ADD COLUMN "invoicedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "SalesCustomer" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "SalesCustomer" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON TABLE "SalesCustomer" FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON TABLE "SalesCustomer" FROM authenticated; END IF;
END $$;
COMMIT;
