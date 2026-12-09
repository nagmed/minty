-- CreateTable
CREATE TABLE "subscriptions_subscription" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "period" TEXT NOT NULL DEFAULT 'monthly',
    "nextChargeAt" DATETIME NOT NULL,
    "remindDays" INTEGER NOT NULL DEFAULT 1,
    "lastNotifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "subscriptions_subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "subscriptions_charge" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "subscriptionId" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "chargedAt" DATETIME NOT NULL,
    "priceIncreased" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "subscriptions_charge_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscriptions_subscription" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "subscriptions_subscription_userId_idx" ON "subscriptions_subscription"("userId");

-- CreateIndex
CREATE INDEX "subscriptions_charge_chargedAt_idx" ON "subscriptions_charge"("chargedAt");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_charge_subscriptionId_chargedAt_key" ON "subscriptions_charge"("subscriptionId", "chargedAt");
