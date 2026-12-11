-- CreateTable
CREATE TABLE "exchange_rate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "from" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "value" REAL NOT NULL,
    "loadedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "exchange_rate_override" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "from" TEXT NOT NULL,
    "value" REAL NOT NULL,
    "setAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "exchange_rate_from_date_key" ON "exchange_rate"("from", "date");

-- CreateIndex
CREATE UNIQUE INDEX "exchange_rate_override_from_key" ON "exchange_rate_override"("from");
