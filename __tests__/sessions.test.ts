import type { PrismaClient } from "@prisma/client";
import { endSession, requireSession, resetSandbox, startSession } from "../lib/sessions";
import { shiftTo } from "../lib/timeShiftEngine";
import { createTestDb, resetAndSeed } from "./helpers/testDb";

jest.setTimeout(60_000);

let prisma: PrismaClient;

beforeAll(() => {
  process.env.JOB_LOG_PATH = "data/test-sessions-job-errors.log";
  prisma = createTestDb("test-sessions");
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
});

beforeEach(async () => {
  await resetAndSeed(prisma);
});

/** Everything a session must restore, including IDs and timestamps. */
async function fullState() {
  return {
    state: await prisma.sandboxState.findUniqueOrThrow({
      where: { id: 1 },
      select: { currentDate: true, sessionActive: true, timeShiftActive: true, snapshotId: true },
    }),
    accounts: await prisma.account.findMany({ orderBy: { id: "asc" } }),
    links: await prisma.accountLink.findMany({ orderBy: { id: "asc" } }),
    transactions: await prisma.transaction.findMany({ orderBy: { id: "asc" } }),
    jobRuns: await prisma.jobRun.findMany({ orderBy: { id: "asc" } }),
  };
}

describe("sessions", () => {
  it("start → deposit → shift → end restores everything exactly", async () => {
    // Give the sandbox some history first so restore covers transactions and job runs.
    await startSession(prisma);
    await shiftTo(prisma, "2027-02-03");
    await prisma.sandboxState.update({ where: { id: 1 }, data: { sessionActive: false, snapshotId: null } });
    await prisma.snapshot.deleteMany();
    const before = await fullState();
    expect(before.transactions.length).toBeGreaterThan(0);
    expect(before.jobRuns.length).toBeGreaterThan(0);

    await startSession(prisma);
    const sav = await prisma.account.findUniqueOrThrow({ where: { accountNumber: "TEST-SAVINGS-001" } });
    await prisma.account.update({
      where: { id: sav.id },
      data: { postedBalanceMicroDollars: { increment: 1_000_000_000n }, modified: true },
    });
    await prisma.account.create({
      data: { accountNumber: "TEST-SAVINGS-004", accountType: "SAVINGS", annualInterestRateBps: 50, openingDate: "2027-02-03", modified: true },
    });
    await shiftTo(prisma, "2027-04-09");
    expect((await fullState()).state.currentDate).toBe("2027-04-09");

    await endSession(prisma);

    expect(await fullState()).toEqual(before);
    expect(await prisma.snapshot.count()).toBe(0);
  });

  it("keeps an account's modified flag from before the session", async () => {
    await prisma.account.update({ where: { accountNumber: "TEST-HYSA-002" }, data: { modified: true } });
    await startSession(prisma);
    await prisma.account.update({ where: { accountNumber: "TEST-HYSA-002" }, data: { modified: false } });
    await endSession(prisma);
    const h = await prisma.account.findUniqueOrThrow({ where: { accountNumber: "TEST-HYSA-002" } });
    expect(h.modified).toBe(true);
  });

  it("continue: a second shift in the same session starts from the session date", async () => {
    await startSession(prisma);
    await shiftTo(prisma, "2027-02-03");
    await shiftTo(prisma, "2027-02-18");
    expect((await prisma.sandboxState.findUniqueOrThrow({ where: { id: 1 } })).currentDate).toBe("2027-02-18");
    await endSession(prisma);
    expect((await prisma.sandboxState.findUniqueOrThrow({ where: { id: 1 } })).currentDate).toBe("2027-01-04");
  });

  it("rejects starting twice and ending without a session", async () => {
    await expect(endSession(prisma)).rejects.toThrow("No active session");
    await startSession(prisma);
    await expect(startSession(prisma)).rejects.toThrow("A session is already active");
  });

  it("requireSession blocks changes outside a session and during a shift", async () => {
    await expect(requireSession(prisma)).rejects.toThrow("Start a session first");
    await startSession(prisma);
    await expect(requireSession(prisma)).resolves.toBeTruthy();
    await prisma.sandboxState.update({ where: { id: 1 }, data: { timeShiftActive: true } });
    await expect(requireSession(prisma)).rejects.toThrow("A time shift is running");
  });

  it("reset deletes everything and reseeds, even mid-session", async () => {
    await startSession(prisma);
    await shiftTo(prisma, "2027-02-03");
    await resetSandbox(prisma);
    const s = await fullState();
    expect(s.state).toEqual({ currentDate: "2027-01-04", sessionActive: false, timeShiftActive: false, snapshotId: null });
    expect(s.accounts).toHaveLength(6);
    expect(s.links).toHaveLength(5);
    expect(s.transactions).toHaveLength(0);
    expect(s.jobRuns).toHaveLength(0);
    expect(await prisma.snapshot.count()).toBe(0);
  });
});
