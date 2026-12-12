-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountNumber" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "postedBalanceMicroDollars" BIGINT NOT NULL DEFAULT 0,
    "accruedInterestMicroDollars" BIGINT NOT NULL DEFAULT 0,
    "annualInterestRateBps" INTEGER NOT NULL,
    "openingDate" TEXT NOT NULL,
    "maturityDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "feeWaiverOverride" BOOLEAN NOT NULL DEFAULT false,
    "referralBonusActive" BOOLEAN NOT NULL DEFAULT false,
    "modified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AccountLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hysaAccountId" TEXT NOT NULL,
    "linkedAccountId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountLink_hysaAccountId_fkey" FOREIGN KEY ("hysaAccountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AccountLink_linkedAccountId_fkey" FOREIGN KEY ("linkedAccountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "transactionType" TEXT NOT NULL,
    "amountMicroDollars" BIGINT NOT NULL,
    "balanceAfterMicroDollars" BIGINT NOT NULL,
    "transactionDate" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Transaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SandboxState" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "currentDate" TEXT NOT NULL,
    "sessionActive" BOOLEAN NOT NULL DEFAULT false,
    "timeShiftActive" BOOLEAN NOT NULL DEFAULT false,
    "snapshotId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Snapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "JobRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobName" TEXT NOT NULL,
    "sandboxDate" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "errorMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_accountNumber_key" ON "Account"("accountNumber");

-- CreateIndex
CREATE UNIQUE INDEX "AccountLink_hysaAccountId_linkedAccountId_key" ON "AccountLink"("hysaAccountId", "linkedAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "JobRun_jobName_sandboxDate_key" ON "JobRun"("jobName", "sandboxDate");

