/*
  Warnings:

  - You are about to drop the column `purgeAfter` on the `Tenant` table. All the data in the column will be lost.

*/
-- CreateTable
CREATE TABLE "BillingEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "tenantId" TEXT,
    "payload" TEXT,
    "processedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "saleId" TEXT,
    "amount" BIGINT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'cash',
    "paidAt" DATETIME NOT NULL,
    "note" TEXT,
    "voidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Payment_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Payment" ("amount", "createdAt", "id", "method", "note", "paidAt", "supplierId", "tenantId", "voidedAt") SELECT "amount", "createdAt", "id", "method", "note", "paidAt", "supplierId", "tenantId", "voidedAt" FROM "Payment";
DROP TABLE "Payment";
ALTER TABLE "new_Payment" RENAME TO "Payment";
CREATE INDEX "Payment_tenantId_paidAt_idx" ON "Payment"("tenantId", "paidAt");
CREATE INDEX "Payment_tenantId_supplierId_idx" ON "Payment"("tenantId", "supplierId");
CREATE UNIQUE INDEX "Payment_saleId_supplierId_key" ON "Payment"("saleId", "supplierId");
CREATE TABLE "new_Tenant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'Credits',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "plan" TEXT NOT NULL DEFAULT 'basic',
    "subscriptionStatus" TEXT NOT NULL DEFAULT 'active',
    "subscriptionExpiresAt" DATETIME,
    "billingProvider" TEXT,
    "billingCustomerId" TEXT,
    "billingSubscriptionId" TEXT,
    "salesThisMonth" INTEGER NOT NULL DEFAULT 0,
    "monthResetAt" DATETIME,
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "themeAccent" TEXT,
    "numberFormat" TEXT NOT NULL DEFAULT 'full',
    "perSalePayments" BOOLEAN NOT NULL DEFAULT false
);
INSERT INTO "new_Tenant" ("billingCustomerId", "billingProvider", "billingSubscriptionId", "createdAt", "currency", "id", "monthResetAt", "name", "numberFormat", "perSalePayments", "plan", "salesThisMonth", "subscriptionExpiresAt", "subscriptionStatus", "theme", "themeAccent") SELECT "billingCustomerId", "billingProvider", "billingSubscriptionId", "createdAt", "currency", "id", "monthResetAt", "name", "numberFormat", "perSalePayments", "plan", "salesThisMonth", "subscriptionExpiresAt", "subscriptionStatus", "theme", "themeAccent" FROM "Tenant";
DROP TABLE "Tenant";
ALTER TABLE "new_Tenant" RENAME TO "Tenant";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "BillingEvent_tenantId_createdAt_idx" ON "BillingEvent"("tenantId", "createdAt");
