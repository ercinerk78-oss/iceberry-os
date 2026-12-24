CREATE TABLE "ProductMarginSnapshot" (
  "id" TEXT NOT NULL,
  "month" VARCHAR(7) NOT NULL,
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "rows" JSONB NOT NULL,
  "schemaVersion" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "ProductMarginSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProductMarginSnapshot_month_capturedAt_idx" ON "ProductMarginSnapshot"("month", "capturedAt");
