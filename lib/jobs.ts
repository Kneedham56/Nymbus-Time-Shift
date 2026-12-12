import type { Account, Prisma } from "@prisma/client";
import { isLastBankingDayOfMonth } from "./dates";
import {
  FEE_THRESHOLD_MICRO,
  MONTHLY_FEE_MICRO,
  REFERRAL_BONUS_BPS,
  dailyInterest,
  roundAccruedForPosting,
} from "./money";
import { JobError, errorMessage } from "./errors";

export type Tx = Prisma.TransactionClient;

export type JobContext = {
  tx: Tx;
  date: string;
  warn: (message: string) => void;
};

export type JobName = "referral-check" | "interest-accrual" | "cd-maturity" | "interest-posting" | "fee-assessment";

type Job = {
  name: JobName;
  /** Whether the job runs at all on this date. */
  runsOn: (date: string) => boolean;
  run: (ctx: JobContext) => Promise<void>;
};

const everyDay = () => true;

/** Runs fn for each account; any error is reported with the job, date, and account. */
async function forEachAccount(
  job: JobName,
  ctx: JobContext,
  accounts: Account[],
  fn: (a: Account) => Promise<void>
): Promise<void> {
  for (const a of accounts) {
    try {
      await fn(a);
    } catch (e) {
      if (e instanceof JobError) throw e;
      throw new JobError(job, ctx.date, a.accountNumber, errorMessage(e));
    }
  }
}

async function postInterest(ctx: JobContext, a: Account, postedMicro: bigint, newAccrued: bigint, extra: Partial<Account>, description: string) {
  const newPosted = a.postedBalanceMicroDollars + postedMicro;
  await ctx.tx.account.update({
    where: { id: a.id },
    data: { postedBalanceMicroDollars: newPosted, accruedInterestMicroDollars: newAccrued, ...extra },
  });
  if (postedMicro > 0n) {
    await ctx.tx.transaction.create({
      data: {
        accountId: a.id,
        transactionType: "INTEREST_CREDIT",
        amountMicroDollars: postedMicro,
        balanceAfterMicroDollars: newPosted,
        transactionDate: ctx.date,
        description,
      },
    });
  }
}

export const JOBS: readonly Job[] = [
  {
    // 6.3–6.5: HYSA with 3+ active linked accounts gets the bonus.
    name: "referral-check",
    runsOn: everyDay,
    run: async (ctx) => {
      const hysas = await ctx.tx.account.findMany({ where: { accountType: "HYSA", status: "ACTIVE" } });
      await forEachAccount("referral-check", ctx, hysas, async (h) => {
        const linked = await ctx.tx.accountLink.count({
          where: { hysaAccountId: h.id, linkedAccount: { status: "ACTIVE" } },
        });
        const active = linked >= 3;
        if (active !== h.referralBonusActive) {
          await ctx.tx.account.update({ where: { id: h.id }, data: { referralBonusActive: active } });
        }
      });
    },
  },
  {
    // 4.3, 4.4, 4.7, 4.8, 6.6–6.9: every calendar day.
    name: "interest-accrual",
    runsOn: everyDay,
    run: async (ctx) => {
      const accounts = await ctx.tx.account.findMany({
        where: { status: "ACTIVE", openingDate: { lte: ctx.date } },
      });
      await forEachAccount("interest-accrual", ctx, accounts, async (a) => {
        if (a.accountType === "CD" && a.maturityDate === ctx.date) return;
        const bonus = a.accountType === "HYSA" && a.referralBonusActive ? REFERRAL_BONUS_BPS : 0;
        const interest = dailyInterest(a.postedBalanceMicroDollars, a.accruedInterestMicroDollars, a.annualInterestRateBps + bonus);
        if (interest === 0n) return;
        await ctx.tx.account.update({
          where: { id: a.id },
          data: { accruedInterestMicroDollars: a.accruedInterestMicroDollars + interest },
        });
      });
    },
  },
  {
    // 4.6: posts on the maturity date regardless of weekday or holiday. Leftover is discarded.
    name: "cd-maturity",
    runsOn: everyDay,
    run: async (ctx) => {
      const cds = await ctx.tx.account.findMany({
        where: { accountType: "CD", status: "ACTIVE", maturityDate: ctx.date },
      });
      await forEachAccount("cd-maturity", ctx, cds, async (cd) => {
        const posted = cd.accruedInterestMicroDollars > 0n ? roundAccruedForPosting(cd.accruedInterestMicroDollars).postedMicro : 0n;
        await postInterest(ctx, cd, posted, 0n, { status: "MATURED" }, "Interest Credit – CD maturity");
      });
    },
  },
  {
    // 4.5, 5.9, 6.10: last banking day of the month.
    name: "interest-posting",
    runsOn: isLastBankingDayOfMonth,
    run: async (ctx) => {
      const accounts = await ctx.tx.account.findMany({
        where: { status: "ACTIVE", accruedInterestMicroDollars: { gt: 0n } },
      });
      await forEachAccount("interest-posting", ctx, accounts, async (a) => {
        const { postedMicro, leftoverMicro } = roundAccruedForPosting(a.accruedInterestMicroDollars);
        await postInterest(ctx, a, postedMicro, leftoverMicro, {}, "Interest Credit");
      });
    },
  },
  {
    // 5.2–5.7, 9.5: last banking day of the month, after posting.
    name: "fee-assessment",
    runsOn: isLastBankingDayOfMonth,
    run: async (ctx) => {
      const savings = await ctx.tx.account.findMany({ where: { accountType: "SAVINGS", status: "ACTIVE" } });
      await forEachAccount("fee-assessment", ctx, savings, async (s) => {
        let amount = 0n;
        let description: string;
        if (s.feeWaiverOverride) {
          description = "No fee assessed – fee waiver active";
        } else if (s.postedBalanceMicroDollars >= FEE_THRESHOLD_MICRO) {
          description = "No fee assessed – balance at or above $5,000";
        } else {
          amount = -MONTHLY_FEE_MICRO;
          description = "Monthly Maintenance Fee";
        }
        const newPosted = s.postedBalanceMicroDollars + amount;
        if (amount !== 0n) {
          await ctx.tx.account.update({ where: { id: s.id }, data: { postedBalanceMicroDollars: newPosted } });
        }
        await ctx.tx.transaction.create({
          data: {
            accountId: s.id,
            transactionType: "MONTHLY_FEE",
            amountMicroDollars: amount,
            balanceAfterMicroDollars: newPosted,
            transactionDate: ctx.date,
            description,
          },
        });
        if (newPosted < 0n) {
          ctx.warn(`Account balance is negative: ${s.accountNumber} after fee on ${ctx.date}`);
        }
      });
    },
  },
];
