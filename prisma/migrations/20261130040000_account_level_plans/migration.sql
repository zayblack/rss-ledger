-- Account-level plans.
-- The plan used to live on Tenant, so a user's workspaces could have different
-- tiers and new workspaces were always created as basic. Move the subscription
-- to User so every workspace owned by an account is the same tier.

-- Add the account-level columns.
ALTER TABLE "User" ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'basic';
ALTER TABLE "User" ADD COLUMN "subscriptionStatus" TEXT NOT NULL DEFAULT 'active';
ALTER TABLE "User" ADD COLUMN "subscriptionExpiresAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "billingProvider" TEXT;
ALTER TABLE "User" ADD COLUMN "billingCustomerId" TEXT;
ALTER TABLE "User" ADD COLUMN "billingSubscriptionId" TEXT;

-- Backfill from the user's earliest-owned workspace (the old source of truth).
-- Users without an owned workspace stay on the basic defaults.
UPDATE "User"
SET
  "plan" = COALESCE((
    SELECT t."plan" FROM "Membership" m
    JOIN "Tenant" t ON t."id" = m."tenantId"
    WHERE m."userId" = "User"."id"
    ORDER BY m."createdAt" ASC LIMIT 1
  ), 'basic'),
  "subscriptionStatus" = COALESCE((
    SELECT t."subscriptionStatus" FROM "Membership" m
    JOIN "Tenant" t ON t."id" = m."tenantId"
    WHERE m."userId" = "User"."id"
    ORDER BY m."createdAt" ASC LIMIT 1
  ), 'active'),
  "subscriptionExpiresAt" = (
    SELECT t."subscriptionExpiresAt" FROM "Membership" m
    JOIN "Tenant" t ON t."id" = m."tenantId"
    WHERE m."userId" = "User"."id"
    ORDER BY m."createdAt" ASC LIMIT 1
  ),
  "billingProvider" = (
    SELECT t."billingProvider" FROM "Membership" m
    JOIN "Tenant" t ON t."id" = m."tenantId"
    WHERE m."userId" = "User"."id"
    ORDER BY m."createdAt" ASC LIMIT 1
  ),
  "billingCustomerId" = (
    SELECT t."billingCustomerId" FROM "Membership" m
    JOIN "Tenant" t ON t."id" = m."tenantId"
    WHERE m."userId" = "User"."id"
    ORDER BY m."createdAt" ASC LIMIT 1
  ),
  "billingSubscriptionId" = (
    SELECT t."billingSubscriptionId" FROM "Membership" m
    JOIN "Tenant" t ON t."id" = m."tenantId"
    WHERE m."userId" = "User"."id"
    ORDER BY m."createdAt" ASC LIMIT 1
  );

-- Trace billing events to the account as well.
ALTER TABLE "BillingEvent" ADD COLUMN "userId" TEXT;

UPDATE "BillingEvent"
SET "userId" = (
  SELECT m."userId" FROM "Membership" m
  WHERE m."tenantId" = "BillingEvent"."tenantId" AND m."role" = 'owner'
  ORDER BY m."createdAt" ASC LIMIT 1
)
WHERE "tenantId" IS NOT NULL;

-- CreateIndex
CREATE INDEX "BillingEvent_userId_createdAt_idx" ON "BillingEvent"("userId", "createdAt");

-- Drop the old per-workspace plan/billing columns. SQLite recreates the table.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Tenant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'Credits',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "salesThisMonth" INTEGER NOT NULL DEFAULT 0,
    "monthResetAt" DATETIME,
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "themeAccent" TEXT,
    "numberFormat" TEXT NOT NULL DEFAULT 'full',
    "perSalePayments" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_Tenant" ("createdAt", "currency", "id", "monthResetAt", "name", "numberFormat", "perSalePayments", "salesThisMonth", "theme", "themeAccent")
SELECT "createdAt", "currency", "id", "monthResetAt", "name", "numberFormat", "perSalePayments", "salesThisMonth", "theme", "themeAccent" FROM "Tenant";
DROP TABLE "Tenant";
ALTER TABLE "new_Tenant" RENAME TO "Tenant";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
