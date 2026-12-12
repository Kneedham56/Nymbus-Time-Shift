// Recalculates expected balances for the seeded accounts with its own math.
// It must not import lib/jobs, lib/timeShiftEngine, or lib/money (10.1, 10.4).
// It uses lib/dates for the banking calendar [Prototype: shared with the jobs].
//
// Inputs are the seed data plus the user's own deposits and withdrawals.
// It never reads job output (interest credits, fees) as input.
import type { Account } from "@prisma/client";
import { addDays, isLastBankingDayOfMonth } from "./dates";
import { SANDBOX_START_DATE, SEED_ACCOUNTS, SEED_LINKS } from "../prisma/seed";

type Expected = { posted: bigint; accrued: bigint };

/** A deposit (positive) or withdrawal (negative) made by the user. */
export type UserMove = { accountNumber: string; date: string; amountMicro: bigint };

export type AccountResult = {
  accountNumber: string;
  expected: { posted: string; accrued: string } | null;
  actual: { posted: string; accrued: string } | null;
  result: "Pass" | "Fail" | "Not run";
  reason: string | null;
};

export type TestCaseResult = {
  name: string;
  status: "PASS" | "FAIL" | "NOT_RUN";
  accounts: AccountResult[];
};

const TEST_CASES: ReadonlyArray<{ name: string; accounts: string[] }> = [
  { name: "3-Month CD Interest Posting", accounts: ["TEST-CD-001"] },
  { name: "Savings Maintenance Fee", accounts: ["TEST-SAVINGS-001", "TEST-SAVINGS-002", "TEST-SAVINGS-003"] },
  { name: "HYSA Referral Bonus", accounts: ["TEST-HYSA-001", "TEST-HYSA-002"] },
];

export const NOT_RUN_REASON = "No days processed yet. Shift time forward to check results.";

// Independent constants and formulas.
const CENT = 10_000n;
const HALF_CENT = 5_000n;
const DAYS_TIMES_BPS = 365n * 10_000n;
const FEE = 10n * 1_000_000n;
const FEE_THRESHOLD = 5_000n * 1_000_000n;
const BONUS_BPS = 10n;

const roundHalfUpToCent = (micro: bigint) => ((micro + HALF_CENT) / CENT) * CENT;

/** Dollar text rounded half up to the cent, e.g. "10014.26". */
export function toCentsText(micro: bigint): string {
  const cents = micro >= 0n ? (micro + HALF_CENT) / CENT : -((-micro + HALF_CENT) / CENT);
  const sign = cents < 0n ? "-" : "";
  const abs = cents < 0n ? -cents : cents;
  return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

/**
 * Replays the seeded accounts from the start date up to (not including) asOf.
 * A user deposit or withdrawal dated D is applied before day D's end-of-day jobs,
 * matching when the sandbox clock reads D.
 */
export function expectedSeedValues(asOf: string, moves: readonly UserMove[] = []): Map<string, Expected> {
  const linkCount = new Map<string, number>();
  for (const [hysa] of SEED_LINKS) linkCount.set(hysa, (linkCount.get(hysa) ?? 0) + 1);

  const state = SEED_ACCOUNTS.map((s) => ({
    seed: s,
    posted: s.postedBalanceMicroDollars,
    accrued: 0n,
    matured: false,
  }));
  const byNumber = new Map(state.map((a) => [a.seed.accountNumber, a]));
  const applyMoves = (day: string) => {
    for (const m of moves) {
      const a = byNumber.get(m.accountNumber);
      if (a && m.date === day) a.posted += m.amountMicro;
    }
  };

  for (let day = SANDBOX_START_DATE; day < asOf; day = addDays(day, 1)) {
    applyMoves(day);
    for (const a of state) {
      if (a.matured) continue;
      const isCd = a.seed.accountType === "CD";
      if (isCd && day === a.seed.maturityDate) {
        // Maturity: no accrual that day, post rounded accrued, discard leftover.
        if (a.accrued > 0n) a.posted += roundHalfUpToCent(a.accrued);
        a.accrued = 0n;
        a.matured = true;
        continue;
      }
      let bps = BigInt(a.seed.annualInterestRateBps);
      if (a.seed.accountType === "HYSA" && (linkCount.get(a.seed.accountNumber) ?? 0) >= 3) bps += BONUS_BPS;
      const base = a.posted + a.accrued;
      if (base > 0n) a.accrued += (base * bps) / DAYS_TIMES_BPS;
    }
    if (isLastBankingDayOfMonth(day)) {
      for (const a of state) {
        if (a.matured || a.accrued <= 0n) continue;
        const post = roundHalfUpToCent(a.accrued);
        a.posted += post;
        a.accrued -= post;
      }
      for (const a of state) {
        if (a.seed.accountType === "SAVINGS" && !a.seed.feeWaiverOverride && a.posted < FEE_THRESHOLD) {
          a.posted -= FEE;
        }
      }
    }
  }
  // Moves made today are already in the balance but no job has run on them yet.
  applyMoves(asOf);
  return new Map(state.map((a) => [a.seed.accountNumber, { posted: a.posted, accrued: a.accrued }]));
}

function checkAccount(number: string, actual: Account | undefined, expected: Expected | undefined, notRun: boolean): AccountResult {
  const exp = expected ? { posted: toCentsText(expected.posted), accrued: toCentsText(expected.accrued) } : null;
  if (!actual) {
    return { accountNumber: number, expected: exp, actual: null, result: "Fail", reason: "Account not found" };
  }
  const act = { posted: toCentsText(actual.postedBalanceMicroDollars), accrued: toCentsText(actual.accruedInterestMicroDollars) };
  if (notRun) {
    return { accountNumber: number, expected: exp, actual: act, result: "Not run", reason: NOT_RUN_REASON };
  }
  if (!exp) {
    return { accountNumber: number, expected: null, actual: act, result: "Fail", reason: "No expected value" };
  }
  const diffs: string[] = [];
  if (exp.posted !== act.posted) diffs.push(`posted expected ${exp.posted}, got ${act.posted}`);
  if (exp.accrued !== act.accrued) diffs.push(`accrued expected ${exp.accrued}, got ${act.accrued}`);
  return {
    accountNumber: number,
    expected: exp,
    actual: act,
    result: diffs.length ? "Fail" : "Pass",
    reason: diffs.length ? diffs.join("; ") : null,
  };
}

/**
 * Compares seeded accounts with expected values at the current sandbox date.
 * Before any day has been processed there is nothing to test, so every case is NOT_RUN.
 */
export function checkResults(currentDate: string, accounts: Account[], moves: readonly UserMove[] = []): TestCaseResult[] {
  const notRun = currentDate <= SANDBOX_START_DATE;
  const expected = expectedSeedValues(currentDate, moves);
  const byNumber = new Map(accounts.map((a) => [a.accountNumber, a]));
  return TEST_CASES.map((tc) => {
    const results = tc.accounts.map((n) => checkAccount(n, byNumber.get(n), expected.get(n), notRun));
    const status = notRun ? "NOT_RUN" : results.every((r) => r.result === "Pass") ? "PASS" : "FAIL";
    return { name: tc.name, status, accounts: results };
  });
}
