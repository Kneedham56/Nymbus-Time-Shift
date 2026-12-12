import { PrismaClient } from "@prisma/client";

export const SANDBOX_START_DATE = "2027-01-04";

export type AccountSeed = {
  accountNumber: string;
  accountType: "CD" | "SAVINGS" | "HYSA";
  postedBalanceMicroDollars: bigint;
  annualInterestRateBps: number;
  maturityDate?: string;
  feeWaiverOverride?: boolean;
};

export const SEED_ACCOUNTS: readonly AccountSeed[] = [
  { accountNumber: "TEST-CD-001", accountType: "CD", postedBalanceMicroDollars: 10_000_000_000n, annualInterestRateBps: 200, maturityDate: "2027-04-04" },
  { accountNumber: "TEST-SAVINGS-001", accountType: "SAVINGS", postedBalanceMicroDollars: 5_500_000_000n, annualInterestRateBps: 50 },
  { accountNumber: "TEST-SAVINGS-002", accountType: "SAVINGS", postedBalanceMicroDollars: 3_000_000_000n, annualInterestRateBps: 50 },
  { accountNumber: "TEST-SAVINGS-003", accountType: "SAVINGS", postedBalanceMicroDollars: 1_000_000_000n, annualInterestRateBps: 50, feeWaiverOverride: true },
  { accountNumber: "TEST-HYSA-001", accountType: "HYSA", postedBalanceMicroDollars: 5_000_000_000n, annualInterestRateBps: 400 },
  { accountNumber: "TEST-HYSA-002", accountType: "HYSA", postedBalanceMicroDollars: 5_000_000_000n, annualInterestRateBps: 400 },
];

export const SEED_LINKS: ReadonlyArray<readonly [hysa: string, linked: string]> = [
  ["TEST-HYSA-001", "TEST-SAVINGS-001"],
  ["TEST-HYSA-001", "TEST-SAVINGS-002"],
  ["TEST-HYSA-001", "TEST-SAVINGS-003"],
  ["TEST-HYSA-002", "TEST-SAVINGS-001"],
  ["TEST-HYSA-002", "TEST-SAVINGS-002"],
];

/**
 * Seeds the sandbox. Everything runs in one transaction, so a failure
 * leaves no partial data. Returns false if seed data already exists.
 */
export async function seed(prisma: PrismaClient): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    if ((await tx.account.count()) > 0) {
      return false;
    }

    const ids = new Map<string, string>();
    for (const a of SEED_ACCOUNTS) {
      const created = await tx.account.create({
        data: {
          accountNumber: a.accountNumber,
          accountType: a.accountType,
          postedBalanceMicroDollars: a.postedBalanceMicroDollars,
          accruedInterestMicroDollars: 0n,
          annualInterestRateBps: a.annualInterestRateBps,
          openingDate: SANDBOX_START_DATE,
          maturityDate: a.maturityDate ?? null,
          status: "ACTIVE",
          feeWaiverOverride: a.feeWaiverOverride ?? false,
          referralBonusActive: false,
          modified: false,
        },
      });
      ids.set(a.accountNumber, created.id);
    }

    for (const [hysa, linked] of SEED_LINKS) {
      await tx.accountLink.create({
        data: { hysaAccountId: ids.get(hysa)!, linkedAccountId: ids.get(linked)! },
      });
    }

    await tx.sandboxState.upsert({
      where: { id: 1 },
      update: { currentDate: SANDBOX_START_DATE, sessionActive: false, timeShiftActive: false, snapshotId: null },
      create: { id: 1, currentDate: SANDBOX_START_DATE, sessionActive: false, timeShiftActive: false },
    });

    return true;
  });
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seed(prisma)
    .then((created) => {
      console.log(created ? "Seed complete: 6 accounts, 5 links created" : "Seed data already exists, skipping seed.");
    })
    .catch((e) => {
      console.error("Seed failed:");
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
