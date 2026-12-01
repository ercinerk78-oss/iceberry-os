ALTER TABLE "FranchiseOrderItem" ADD COLUMN "manualMissingQuantity" DOUBLE PRECISION;
ALTER TABLE "FranchiseOrderItem" ADD CONSTRAINT "FranchiseOrderItem_manualMissingQuantity_check"
CHECK ("manualMissingQuantity" IS NULL OR (
  "manualShortShipment" = TRUE AND
  "manualMissingQuantity" > 0 AND
  "manualMissingQuantity" <= "quantity"
));
