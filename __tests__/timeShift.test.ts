import fs from "fs";
import path from "path";
import type { PrismaClient } from "@prisma/client";
import { shiftTo } from "../lib/timeShiftEngine";
import { JobError } from "../lib/errors";
import { checkResults } from "../lib/resultsChecker";
import { moveMoney } from "../lib/accounts";
import { cents, createTestDb, resetAndSeed } from "./helpers/testDb";

jest.setTimeout(60_000);

const LOG = path.join(__dirname, "..", "data", "test-shift-job-errors.log");
let prisma: PrismaClient;

beforeAll(() => {
  process.env.JOB_LOG_PATH = LOG;
  prisma = createTestDb("test-shift");
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
});

beforeEach(async () => {
  if (fs.existsSync(LOG)) fs.unlinkSync(LOG);
  await resetAndSeed(prisma);
  // Sessions are task 4. Mark one active directly.
  await prisma.sandboxState.update({ where: { id: 1 }, data: { sessionActive: true } });
});

// From design.md "Expected Values". Do not edit to make a test pass.
const EXPECTED: Record<string, Record<string, [string, string]>> = {
  "2027-02-03": {
    "TEST-CD-001": ["10,014.26", "2.19"],
    "TEST-SAVINGS-001": ["5,501.96", "0.30"],
    "TEST-SAVINGS-002": ["2,991.07", "0.16"],
    "TEST-SAVINGS-003": ["1,000.36", "0.05"],
    "TEST-HYSA-001": ["5,014.62", "2.26"],
    "TEST-HYSA-002": ["5,014.27", "2.19"],
  },
  "2027-02-18": {
    "TEST-CD-001": ["10,014.26", "10.43"],
    "TEST-SAVINGS-001": ["5,501.96", "1.43"],
    "TEST-SAVINGS-002": ["2,991.07", "0.78"],
    "TEST-SAVINGS-003": ["1,000.36", "0.26"],
    "TEST-HYSA-001": ["5,014.62", "10.72"],
    "TEST-HYSA-002": ["5,014.27", "10.45"],
  },
  "2027-04-09": {
    "TEST-CD-001": ["10,049.44", "0.00"],
    "TEST-SAVINGS-001": ["5,506.56", "0.60"],
    "TEST-SAVINGS-002": ["2,973.56", "0.33"],
    "TEST-SAVINGS-003": ["1,001.19", "0.11"],
    "TEST-HYSA-001": ["5,049.10", "4.54"],
    "TEST-HYSA-002": ["5,047.90", "4.42"],
  },
};

async function balances(): Promise<Record<string, [string, string]>> {
  const accounts = await prisma.account.findMany();
  return Object.fromEntries(
    accounts.map((a) => [a.accountNumber, [cents(a.postedBalanceMicroDollars), cents(a.accruedInterestMicroDollars)]])
  );
}

async function rawState() {
  return (await prisma.account.findMany({ orderBy: { accountNumber: "asc" } })).map((a) => ({
    n: a.accountNumber,
    p: a.postedBalanceMicroDollars,
    a: a.accruedInterestMicroDollars,
    s: a.status,
    r: a.referralBonusActive,
  }));
}

describe("expected values", () => {
  it.each([
    ["2027-02-03", 30],
    ["2027-02-18", 45],
    ["2027-04-09", 95],
  ])("shift to %s (%i days) matches the table", async (target, days) => {
    const result = await shiftTo(prisma, target);
    expect(result.days).toBe(days);
    expect(result.finalDate).toBe(target);
    expect(await balances()).toEqual(EXPECTED[target]);
    expect((await prisma.sandboxState.findUnique({ where: { id: 1 } }))?.currentDate).toBe(target);
  });

  it("30 days then 15 days equals 45 days, to the micro-dollar", async () => {
    await shiftTo(prisma, "2027-02-18");
    const oneShift = await rawState();

    await resetAndSeed(prisma);
    await prisma.sandboxState.update({ where: { id: 1 }, data: { sessionActive: true } });
    await shiftTo(prisma, "2027-02-03");
    await shiftTo(prisma, "2027-02-18");
    expect(await rawState()).toEqual(oneShift);
  });
});

describe("jobs and records", () => {
  it("writes interest, fee, and no-fee records with balance after", async () => {
    await shiftTo(prisma, "2027-02-03");
    const tx = await prisma.transaction.findMany({ include: { account: true } });
    const find = (n: string, type: string) =>
      tx.filter((t) => t.account.accountNumber === n && t.transactionType === type);

    const cdCredit = find("TEST-CD-001", "INTEREST_CREDIT");
    expect(cdCredit).toHaveLength(1);
    expect(cdCredit[0].transactionDate).toBe("2027-01-29");
    expect(cents(cdCredit[0].amountMicroDollars)).toBe("14.26");
    expect(cents(cdCredit[0].balanceAfterMicroDollars)).toBe("10,014.26");

    const fee = find("TEST-SAVINGS-002", "MONTHLY_FEE");
    expect(fee).toHaveLength(1);
    expect(fee[0].amountMicroDollars).toBe(-10_000_000n);
    expect(fee[0].description).toBe("Monthly Maintenance Fee");
    expect(cents(fee[0].balanceAfterMicroDollars)).toBe("2,991.07");

    const noFee1 = find("TEST-SAVINGS-001", "MONTHLY_FEE");
    expect(noFee1).toHaveLength(1);
    expect(noFee1[0].amountMicroDollars).toBe(0n);
    expect(noFee1[0].description).toMatch(/No fee assessed/);

    const noFee3 = find("TEST-SAVINGS-003", "MONTHLY_FEE");
    expect(noFee3).toHaveLength(1);
    expect(noFee3[0].amountMicroDollars).toBe(0n);
    expect(noFee3[0].description).toMatch(/waiver/);

    expect(find("TEST-HYSA-001", "MONTHLY_FEE")).toHaveLength(0);
  });

  it("records job runs: daily jobs every day, monthly jobs on the last banking day only", async () => {
    await shiftTo(prisma, "2027-02-03");
    const runs = await prisma.jobRun.findMany();
    const count = (name: string) => runs.filter((r) => r.jobName === name && r.status === "SUCCESS").length;
    expect(count("referral-check")).toBe(30);
    expect(count("interest-accrual")).toBe(30);
    expect(count("cd-maturity")).toBe(30);
    expect(runs.filter((r) => r.jobName === "interest-posting").map((r) => r.sandboxDate)).toEqual(["2027-01-29"]);
    expect(runs.filter((r) => r.jobName === "fee-assessment").map((r) => r.sandboxDate)).toEqual(["2027-01-29"]);
  });

  it("matures the CD on Sunday 2027-04-04 and stops accruing", async () => {
    await shiftTo(prisma, "2027-04-05");
    const cd = await prisma.account.findUniqueOrThrow({ where: { accountNumber: "TEST-CD-001" } });
    expect(cd.status).toBe("MATURED");
    expect(cd.accruedInterestMicroDollars).toBe(0n);
    const credit = await prisma.transaction.findFirst({
      where: { accountId: cd.id, transactionDate: "2027-04-04", transactionType: "INTEREST_CREDIT" },
    });
    expect(credit).not.toBeNull();
  });

  it("sets the referral flag only for the HYSA with 3 links", async () => {
    await shiftTo(prisma, "2027-01-05");
    const h1 = await prisma.account.findUniqueOrThrow({ where: { accountNumber: "TEST-HYSA-001" } });
    const h2 = await prisma.account.findUniqueOrThrow({ where: { accountNumber: "TEST-HYSA-002" } });
    expect(h1.referralBonusActive).toBe(true);
    expect(h2.referralBonusActive).toBe(false);
  });

  it("applies a fee that makes the balance negative and logs a warning, not an error", async () => {
    await prisma.account.create({
      data: {
        accountNumber: "TEST-SAVINGS-900",
        accountType: "SAVINGS",
        postedBalanceMicroDollars: 5_000_000n, // $5
        annualInterestRateBps: 0,
        openingDate: "2027-01-04",
      },
    });
    await shiftTo(prisma, "2027-02-01");
    const a = await prisma.account.findUniqueOrThrow({ where: { accountNumber: "TEST-SAVINGS-900" } });
    expect(a.postedBalanceMicroDollars).toBe(-5_000_000n);
    expect(fs.readFileSync(LOG, "utf8")).toMatch(/WARN Account balance is negative: TEST-SAVINGS-900/);
    expect(await prisma.jobRun.count({ where: { status: "FAILURE" } })).toBe(0);
  });
});

describe("failure and rollback", () => {
  it("rolls back the whole day, records the failure, and can retry", async () => {
    await shiftTo(prisma, "2027-01-10");
    const before = await rawState();

    // Bad data: a negative rate makes the accrual job throw.
    await prisma.account.update({ where: { accountNumber: "TEST-SAVINGS-002" }, data: { annualInterestRateBps: -1 } });

    const err = await shiftTo(prisma, "2027-01-20").catch((e) => e);
    expect(err).toBeInstanceOf(JobError);
    expect(err).toMatchObject({ jobName: "interest-accrual", date: "2027-01-10", accountNumber: "TEST-SAVINGS-002" });

    // Nothing from 2027-01-10 was kept, including the referral check that ran first.
    expect(await rawState()).toEqual(before);
    const state = await prisma.sandboxState.findUniqueOrThrow({ where: { id: 1 } });
    expect(state.currentDate).toBe("2027-01-10");
    expect(state.timeShiftActive).toBe(false);
    expect(await prisma.jobRun.findMany({ where: { sandboxDate: "2027-01-10" } })).toEqual([
      expect.objectContaining({ jobName: "interest-accrual", status: "FAILURE" }),
    ]);
    expect(fs.readFileSync(LOG, "utf8")).toMatch(/ERROR Job interest-accrual failed on 2027-01-10 for TEST-SAVINGS-002/);

    // Fix the data and retry. The FAILURE row becomes SUCCESS.
    await prisma.account.update({ where: { accountNumber: "TEST-SAVINGS-002" }, data: { annualInterestRateBps: 50 } });
    await shiftTo(prisma, "2027-01-20");
    const run = await prisma.jobRun.findUniqueOrThrow({
      where: { jobName_sandboxDate: { jobName: "interest-accrual", sandboxDate: "2027-01-10" } },
    });
    expect(run.status).toBe("SUCCESS");
  });
});

describe("validation", () => {
  it("rejects bad target dates and shifts without a session", async () => {
    await expect(shiftTo(prisma, "2027-01-04")).rejects.toThrow("Target date must be in the future");
    await expect(shiftTo(prisma, "2027-01-01")).rejects.toThrow("Target date must be in the future");
    await expect(shiftTo(prisma, "2031-01-01")).rejects.toThrow(/beyond the available holiday calendar/);
    await expect(shiftTo(prisma, "2027-02-30")).rejects.toThrow(/real date/);
    await prisma.sandboxState.update({ where: { id: 1 }, data: { sessionActive: false } });
    await expect(shiftTo(prisma, "2027-02-03")).rejects.toThrow("Start a session before shifting time");
  });

  it("rejects a shift while another is running", async () => {
    await prisma.sandboxState.update({ where: { id: 1 }, data: { timeShiftActive: true } });
    await expect(shiftTo(prisma, "2027-02-03")).rejects.toThrow("A time shift is already running");
  });
});

describe("results checker", () => {
  it.each(["2027-02-03", "2027-02-18", "2027-04-09"])("passes every test case at %s", async (target) => {
    await shiftTo(prisma, target);
    const results = checkResults(target, await prisma.account.findMany());
    expect(results.map((r) => [r.name, r.status])).toEqual([
      ["3-Month CD Interest Posting", "PASS"],
      ["Savings Maintenance Fee", "PASS"],
      ["HYSA Referral Bonus", "PASS"],
    ]);
  });

  it("agrees with the Expected Values table", async () => {
    for (const target of Object.keys(EXPECTED)) {
      const results = checkResults(target, await prisma.account.findMany());
      for (const r of results.flatMap((c) => c.accounts)) {
        const [posted, accrued] = EXPECTED[target][r.accountNumber];
        expect([r.expected?.posted, r.expected?.accrued]).toEqual([posted.replace(/,/g, ""), accrued]);
      }
    }
  });

  it("fails an account that is off by one cent and explains why", async () => {
    await shiftTo(prisma, "2027-02-03");
    await prisma.account.update({
      where: { accountNumber: "TEST-HYSA-002" },
      data: { postedBalanceMicroDollars: { increment: 10_000n } },
    });
    const hysa = checkResults("2027-02-03", await prisma.account.findMany()).find((c) => c.name === "HYSA Referral Bonus")!;
    expect(hysa.status).toBe("FAIL");
    expect(hysa.accounts.find((a) => a.accountNumber === "TEST-HYSA-002")).toMatchObject({
      result: "Fail",
      reason: "posted expected 5014.27, got 5014.28",
    });
  });

  it("shows Not run before any day has been processed", async () => {
    const results = checkResults("2027-01-04", await prisma.account.findMany());
    expect(results.map((r) => r.status)).toEqual(["NOT_RUN", "NOT_RUN", "NOT_RUN"]);
    expect(results.flatMap((r) => r.accounts).every((a) => a.result === "Not run")).toBe(true);
  });

  it("includes deposits and withdrawals in expected values, so changed accounts are still checked", async () => {
    await shiftTo(prisma, "2027-02-03");
    await moveMoney(prisma, "TEST-HYSA-001", "DEPOSIT", "1000.00");
    await moveMoney(prisma, "TEST-HYSA-002", "DEPOSIT", "250.00");
    await moveMoney(prisma, "TEST-SAVINGS-001", "WITHDRAWAL", "600.00"); // drops below $5,000: fee on Feb 26
    await moveMoney(prisma, "TEST-SAVINGS-002", "DEPOSIT", "2500.00"); // rises above $5,000: no fee on Feb 26
    await shiftTo(prisma, "2027-02-20");
    await moveMoney(prisma, "TEST-HYSA-001", "WITHDRAWAL", "100.00");
    await shiftTo(prisma, "2027-03-02");

    const moves = (
      await prisma.transaction.findMany({
        where: { transactionType: { in: ["DEPOSIT", "WITHDRAWAL"] } },
        include: { account: true },
      })
    ).map((t) => ({ accountNumber: t.account.accountNumber, date: t.transactionDate, amountMicro: t.amountMicroDollars }));
    const accounts = await prisma.account.findMany();

    const results = checkResults("2027-03-02", accounts, moves);
    expect(results.map((r) => [r.name, r.status])).toEqual([
      ["3-Month CD Interest Posting", "PASS"],
      ["Savings Maintenance Fee", "PASS"],
      ["HYSA Referral Bonus", "PASS"],
    ]);

    // The checker is really using the moves: without them these accounts fail.
    const ignoringMoves = checkResults("2027-03-02", accounts);
    expect(ignoringMoves.find((r) => r.name === "HYSA Referral Bonus")!.status).toBe("FAIL");
    expect(ignoringMoves.find((r) => r.name === "Savings Maintenance Fee")!.status).toBe("FAIL");

    // The fee logic followed the new balances, and the HYSA bonus is unaffected by deposits.
    const feeOn = async (n: string) =>
      (await prisma.transaction.findFirstOrThrow({
        where: { account: { accountNumber: n }, transactionType: "MONTHLY_FEE", transactionDate: "2027-02-26" },
      })).amountMicroDollars;
    expect(await feeOn("TEST-SAVINGS-001")).toBe(-10_000_000n);
    expect(await feeOn("TEST-SAVINGS-002")).toBe(0n);
    const h1 = accounts.find((a) => a.accountNumber === "TEST-HYSA-001")!;
    const h2 = accounts.find((a) => a.accountNumber === "TEST-HYSA-002")!;
    expect([h1.referralBonusActive, h2.referralBonusActive]).toEqual([true, false]);
  });
});
