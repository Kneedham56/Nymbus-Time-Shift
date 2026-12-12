import type { Account, PrismaClient, Transaction } from "@prisma/client";
import { CALENDAR_LAST_YEAR, isInCalendarRange, isValidDate } from "./dates";
import { InputError, NotFoundError } from "./errors";
import { formatDollars, formatRatePercent, parseDollars, parseRatePercent } from "./money";
import { requireSession } from "./sessions";

export const CD_LOCKED_MESSAGE = "Deposits and withdrawals are not allowed on CDs until maturity.";

const ACCOUNT_TYPES = ["CD", "SAVINGS", "HYSA"] as const;
type AccountType = (typeof ACCOUNT_TYPES)[number];

export type AccountView = ReturnType<typeof toAccountView>;

export function toAccountView(a: Account & { linkedFrom?: { linkedAccount: { accountNumber: string } }[] }) {
  return {
    accountNumber: a.accountNumber,
    accountType: a.accountType,
    status: a.status,
    posted: formatDollars(a.postedBalanceMicroDollars),
    accrued: formatDollars(a.accruedInterestMicroDollars),
    total: formatDollars(a.postedBalanceMicroDollars + a.accruedInterestMicroDollars),
    postedMicro: a.postedBalanceMicroDollars.toString(),
    accruedMicro: a.accruedInterestMicroDollars.toString(),
    annualRatePercent: formatRatePercent(a.annualInterestRateBps),
    openingDate: a.openingDate,
    maturityDate: a.maturityDate,
    feeWaiverOverride: a.feeWaiverOverride,
    referralBonusActive: a.referralBonusActive,
    modified: a.modified,
    linkedAccounts: (a.linkedFrom ?? []).map((l) => l.linkedAccount.accountNumber).sort(),
  };
}

export function toTransactionView(t: Transaction) {
  return {
    id: t.id,
    date: t.transactionDate,
    createdAt: t.createdAt.toISOString(),
    type: t.transactionType,
    amount: formatDollars(t.amountMicroDollars),
    balanceAfter: formatDollars(t.balanceAfterMicroDollars),
    description: t.description,
  };
}

export async function listAccounts(prisma: PrismaClient) {
  const accounts = await prisma.account.findMany({
    orderBy: { accountNumber: "asc" },
    include: { linkedFrom: { include: { linkedAccount: { select: { accountNumber: true } } } } },
  });
  return accounts.map(toAccountView);
}

export async function listTransactions(prisma: PrismaClient, accountNumber: string) {
  const account = await prisma.account.findUnique({ where: { accountNumber } });
  if (!account) throw new NotFoundError(`Account ${accountNumber} not found`);
  const txs = await prisma.transaction.findMany({
    where: { accountId: account.id },
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
  });
  return txs.map(toTransactionView);
}

function parseAmount(text: unknown): bigint {
  if (typeof text !== "string") throw new InputError("Amount is required");
  let micro: bigint;
  try {
    micro = parseDollars(text.trim());
  } catch (e) {
    throw new InputError((e as Error).message);
  }
  if (micro <= 0n) throw new InputError("Amount must be greater than 0");
  return micro;
}

/** 7.4–7.6: deposit or withdraw on a non-CD (or matured CD) during a session. */
export async function moveMoney(
  prisma: PrismaClient,
  accountNumber: string,
  kind: "DEPOSIT" | "WITHDRAWAL",
  amountText: unknown
) {
  const amount = parseAmount(amountText);
  return prisma.$transaction(async (tx) => {
    const state = await requireSession(tx);
    const account = await tx.account.findUnique({ where: { accountNumber } });
    if (!account) throw new NotFoundError(`Account ${accountNumber} not found`);
    if (account.accountType === "CD" && account.status !== "MATURED") throw new InputError(CD_LOCKED_MESSAGE);
    if (kind === "WITHDRAWAL" && amount > account.postedBalanceMicroDollars) {
      throw new InputError("Withdrawal is more than the posted balance");
    }
    const signed = kind === "DEPOSIT" ? amount : -amount;
    const updated = await tx.account.update({
      where: { id: account.id },
      data: { postedBalanceMicroDollars: account.postedBalanceMicroDollars + signed, modified: true },
    });
    await tx.transaction.create({
      data: {
        accountId: account.id,
        transactionType: kind,
        amountMicroDollars: signed,
        balanceAfterMicroDollars: updated.postedBalanceMicroDollars,
        transactionDate: state.currentDate,
        description: kind === "DEPOSIT" ? "Deposit" : "Withdrawal",
      },
    });
    return toAccountView(updated);
  });
}

export type CreateAccountInput = {
  accountType?: unknown;
  initialBalance?: unknown;
  annualRatePercent?: unknown;
  maturityDate?: unknown;
  feeWaiverOverride?: unknown;
};

/** 7.8, 7.9: creates a TEST- account opened on the current sandbox date. */
export async function createAccount(prisma: PrismaClient, input: CreateAccountInput) {
  const type = input.accountType;
  if (typeof type !== "string" || !ACCOUNT_TYPES.includes(type as AccountType)) {
    throw new InputError("Account type must be CD, SAVINGS, or HYSA");
  }
  const balance = parseAmount(input.initialBalance);
  if (typeof input.annualRatePercent !== "string" || input.annualRatePercent.trim() === "") {
    throw new InputError("Annual interest rate is required");
  }
  let bps: number;
  try {
    bps = parseRatePercent(input.annualRatePercent.trim());
  } catch (e) {
    throw new InputError((e as Error).message);
  }

  return prisma.$transaction(async (tx) => {
    const state = await requireSession(tx);

    let maturityDate: string | null = null;
    if (type === "CD") {
      if (typeof input.maturityDate !== "string" || !isValidDate(input.maturityDate)) {
        throw new InputError("Maturity date is required for a CD (YYYY-MM-DD)");
      }
      if (input.maturityDate <= state.currentDate) throw new InputError("Maturity date must be after the current sandbox date");
      if (!isInCalendarRange(input.maturityDate)) {
        throw new InputError(`Maturity date is beyond the available holiday calendar (ends ${CALENDAR_LAST_YEAR}-12-31)`);
      }
      maturityDate = input.maturityDate;
    }

    // Next number for this type, e.g. TEST-SAVINGS-004.
    const prefix = `TEST-${type}-`;
    const existing = await tx.account.findMany({ where: { accountNumber: { startsWith: prefix } }, select: { accountNumber: true } });
    const next = Math.max(0, ...existing.map((a) => Number(a.accountNumber.slice(prefix.length)) || 0)) + 1;
    const accountNumber = `${prefix}${String(next).padStart(3, "0")}`;

    const account = await tx.account.create({
      data: {
        accountNumber,
        accountType: type,
        postedBalanceMicroDollars: balance,
        annualInterestRateBps: bps,
        openingDate: state.currentDate,
        maturityDate,
        feeWaiverOverride: type === "SAVINGS" && input.feeWaiverOverride === true,
        modified: true,
      },
    });
    await tx.transaction.create({
      data: {
        accountId: account.id,
        transactionType: "DEPOSIT",
        amountMicroDollars: balance,
        balanceAfterMicroDollars: balance,
        transactionDate: state.currentDate,
        description: "Opening deposit",
      },
    });
    return toAccountView(account);
  });
}

export async function listJobRuns(prisma: PrismaClient) {
  const runs = await prisma.jobRun.findMany({ orderBy: [{ sandboxDate: "desc" }, { createdAt: "desc" }], take: 100 });
  return runs.map((r) => ({
    jobName: r.jobName,
    sandboxDate: r.sandboxDate,
    status: r.status,
    errorMessage: r.errorMessage,
    executedAt: r.createdAt.toISOString(),
  }));
}
