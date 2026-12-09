ALTER TABLE "User" ADD COLUMN "orderShortageAccess" BOOLEAN NOT NULL DEFAULT false;

-- Explicitly requested account grant; other users and shared roles are unchanged.
WITH granted AS (
  UPDATE "User"
  SET "orderShortageAccess" = true,
      "sessionVersion" = "sessionVersion" + 1,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE lower("email") = 'ismail.hepsever@gmail.com'
    AND "isActive" = true AND "archivedAt" IS NULL
    AND "role" NOT IN ('BRANCH_OWNER', 'BRANCH_MANAGER')
  RETURNING "id"
)
INSERT INTO "AuditLog" ("id", "action", "entityType", "entityId", "description", "createdAt")
SELECT 'order-shortage-access-' || "id", 'USER_ORDER_SHORTAGE_ACCESS_GRANTED', 'User', "id",
       'Talep edilen hesap için sınırlı merkez sipariş ve eksik sevk/muadil yönetimi açıldı; sipariş onayı, iptal ve fatura yetkisi verilmedi.',
       CURRENT_TIMESTAMP
FROM granted;
