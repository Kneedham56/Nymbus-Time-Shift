import type { PrismaClient } from "@prisma/client";
import { createTestDb } from "./helpers/testDb";

jest.setTimeout(60_000);

// Route modules read DATABASE_URL when lib/db loads, so import them after setting it.
let prisma: PrismaClient;
let routes: {
  state: typeof import("../app/api/state/route");
  start: typeof import("../app/api/sessions/start/route");
  end: typeof import("../app/api/sessions/end/route");
  reset: typeof import("../app/api/reset/route");
  shift: typeof import("../app/api/time-shift/route");
  accounts: typeof import("../app/api/accounts/route");
  txs: typeof import("../app/api/accounts/[number]/transactions/route");
  deposit: typeof import("../app/api/accounts/[number]/deposit/route");
  withdraw: typeof import("../app/api/accounts/[number]/withdraw/route");
  results: typeof import("../app/api/test-results/route");
  jobRuns: typeof import("../app/api/job-runs/route");
};

beforeAll(async () => {
  prisma = createTestDb("test-api");
  process.env.DATABASE_URL = "file:../data/test-api.db";
  process.env.JOB_LOG_PATH = "data/test-api-job-errors.log";
  routes = {
    state: await import("../app/api/state/route"),
    start: await import("../app/api/sessions/start/route"),
    end: await import("../app/api/sessions/end/route"),
    reset: await import("../app/api/reset/route"),
    shift: await import("../app/api/time-shift/route"),
    accounts: await import("../app/api/accounts/route"),
    txs: await import("../app/api/accounts/[number]/transactions/route"),
    deposit: await import("../app/api/accounts/[number]/deposit/route"),
    withdraw: await import("../app/api/accounts/[number]/withdraw/route"),
    results: await import("../app/api/test-results/route"),
    jobRuns: await import("../app/api/job-runs/route"),
  };
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("../lib/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
});

beforeEach(async () => {
  await routes.reset.POST();
});

const post = (body: unknown) =>
  new Request("http://test/api", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const params = (number: string) => ({ params: Promise.resolve({ number }) });

async function json(res: Response | Promise<Response>) {
  const r = await res;
  return { status: r.status, body: await r.json() };
}

async function shift(targetDate: string) {
  const res = await routes.shift.POST(post({ targetDate }));
  if (res.status !== 200) return { status: res.status, lines: [await res.json()] };
  const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
  return { status: res.status, lines };
}

describe("full session through the API", () => {
  it("start → shift 30 days → results pass → deposit → still checked and passing → end", async () => {
    expect(await json(routes.state.GET())).toEqual({
      status: 200,
      body: { currentDate: "2027-01-04", sessionActive: false, timeShiftActive: false },
    });
    const initial = await json(routes.results.GET());
    expect(initial.body.cases.map((c: { status: string }) => c.status)).toEqual(["NOT_RUN", "NOT_RUN", "NOT_RUN"]);

    expect((await json(routes.start.POST())).status).toBe(200);

    const s = await shift("2027-02-03");
    expect(s.status).toBe(200);
    expect(s.lines).toHaveLength(31);
    expect(s.lines[0]).toEqual({ date: "2027-01-04", day: 1, totalDays: 30 });
    expect(s.lines[29]).toEqual({ date: "2027-02-02", day: 30, totalDays: 30 });
    expect(s.lines[30]).toMatchObject({ done: true, finalDate: "2027-02-03", days: 30 });
    expect(s.lines[30].jobsRun).toBe(30 * 3 + 2);

    const results = await json(routes.results.GET());
    expect(results.body.currentDate).toBe("2027-02-03");
    expect(results.body.cases.map((c: { status: string }) => c.status)).toEqual(["PASS", "PASS", "PASS"]);

    const accounts = await json(routes.accounts.GET());
    const cd = accounts.body.find((a: { accountNumber: string }) => a.accountNumber === "TEST-CD-001");
    expect(cd).toMatchObject({ posted: "10,014.26", accrued: "2.19", total: "10,016.45", status: "ACTIVE", annualRatePercent: "2.00" });
    const h1 = accounts.body.find((a: { accountNumber: string }) => a.accountNumber === "TEST-HYSA-001");
    expect(h1.linkedAccounts).toEqual(["TEST-SAVINGS-001", "TEST-SAVINGS-002", "TEST-SAVINGS-003"]);
    expect(h1.referralBonusActive).toBe(true);

    const dep = await json(routes.deposit.POST(post({ amount: "100.00" }), params("TEST-SAVINGS-002")));
    expect(dep.status).toBe(200);
    expect(dep.body).toMatchObject({ posted: "3,091.07", modified: true });

    const hdep = await json(routes.deposit.POST(post({ amount: "500.00" }), params("TEST-HYSA-001")));
    expect(hdep.status).toBe(200);

    const after = await json(routes.results.GET());
    const fee = after.body.cases.find((c: { name: string }) => c.name === "Savings Maintenance Fee");
    expect(fee.accounts.find((a: { accountNumber: string }) => a.accountNumber === "TEST-SAVINGS-002")).toMatchObject({
      result: "Pass",
      expected: { posted: "3091.07", accrued: "0.16" },
    });
    expect(after.body.cases.map((c: { status: string }) => c.status)).toEqual(["PASS", "PASS", "PASS"]);

    const txs = await json(routes.txs.GET(new Request("http://test"), params("TEST-SAVINGS-002")));
    expect(txs.body[0]).toMatchObject({ date: "2027-02-03", type: "DEPOSIT", amount: "100.00", balanceAfter: "3,091.07" });

    const runs = await json(routes.jobRuns.GET());
    expect(runs.body).toHaveLength(92);
    expect(runs.body[0].sandboxDate).toBe("2027-02-02");

    // Shift past the next month end: interest on the deposits, results still pass.
    expect((await shift("2027-03-02")).lines.at(-1)).toMatchObject({ done: true });
    const later = await json(routes.results.GET());
    expect(later.body.cases.map((c: { status: string }) => c.status)).toEqual(["PASS", "PASS", "PASS"]);

    expect((await json(routes.end.POST())).status).toBe(200);
    expect((await json(routes.state.GET())).body).toEqual({ currentDate: "2027-01-04", sessionActive: false, timeShiftActive: false });
    const restored = await json(routes.accounts.GET());
    expect(restored.body.find((a: { accountNumber: string }) => a.accountNumber === "TEST-SAVINGS-002")).toMatchObject({
      posted: "3,000.00",
      accrued: "0.00",
      modified: false,
    });
  });
});

describe("errors", () => {
  it("time shift: 400 with a clear message", async () => {
    expect((await shift("2027-02-03")).lines[0]).toEqual({ error: "Start a session before shifting time" });
    await routes.start.POST();
    expect(await shift("2027-01-04")).toEqual({ status: 400, lines: [{ error: "Target date must be in the future" }] });
    expect((await shift("2031-01-02")).lines[0].error).toMatch(/beyond the available holiday calendar/);
    expect((await shift("tomorrow")).status).toBe(400);
  });

  it("time shift: a job failure streams the job, date, and account", async () => {
    await routes.start.POST();
    await prisma.account.update({ where: { accountNumber: "TEST-HYSA-002" }, data: { annualInterestRateBps: -5 } });
    const s = await shift("2027-01-10");
    expect(s.lines).toEqual([
      expect.objectContaining({ jobName: "interest-accrual", date: "2027-01-04", accountNumber: "TEST-HYSA-002" }),
    ]);
    expect((await json(routes.state.GET())).body).toMatchObject({ currentDate: "2027-01-04", timeShiftActive: false });
  });

  it("sessions: 400 when starting twice or ending with none", async () => {
    expect(await json(routes.end.POST())).toEqual({ status: 400, body: { error: "No active session" } });
    await routes.start.POST();
    expect((await json(routes.start.POST())).status).toBe(400);
  });

  it("deposit and withdraw: session, CD lock, bad amounts, overdraft, unknown account", async () => {
    const dep = (n: string, amount: unknown) => json(routes.deposit.POST(post({ amount }), params(n)));
    const wd = (n: string, amount: unknown) => json(routes.withdraw.POST(post({ amount }), params(n)));

    expect(await dep("TEST-SAVINGS-001", "10")).toEqual({ status: 400, body: { error: "Start a session first" } });
    await routes.start.POST();
    expect(await dep("TEST-CD-001", "10")).toEqual({
      status: 400,
      body: { error: "Deposits and withdrawals are not allowed on CDs until maturity." },
    });
    expect((await wd("TEST-CD-001", "10")).status).toBe(400);
    for (const bad of ["abc", "1.234", "", "-5", "0", undefined]) {
      expect((await dep("TEST-SAVINGS-001", bad)).status).toBe(400);
    }
    expect(await wd("TEST-SAVINGS-003", "1000.01")).toEqual({ status: 400, body: { error: "Withdrawal is more than the posted balance" } });
    expect((await wd("TEST-SAVINGS-003", "1000.00")).body.posted).toBe("0.00");
    expect((await dep("TEST-NOPE-001", "10")).status).toBe(404);
  });

  it("deposit is allowed on a CD after maturity", async () => {
    await routes.start.POST();
    await shift("2027-04-05");
    const r = await json(routes.deposit.POST(post({ amount: "1.00" }), params("TEST-CD-001")));
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("MATURED");
  });
});

describe("create account", () => {
  it("creates the next TEST- number, opened today, marked modified, with an opening deposit", async () => {
    await routes.start.POST();
    const r = await json(routes.accounts.POST(post({ accountType: "SAVINGS", initialBalance: "250.50", annualRatePercent: "0.5", feeWaiverOverride: true })));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      accountNumber: "TEST-SAVINGS-004",
      posted: "250.50",
      annualRatePercent: "0.50",
      openingDate: "2027-01-04",
      feeWaiverOverride: true,
      modified: true,
    });
    const txs = await json(routes.txs.GET(new Request("http://test"), params("TEST-SAVINGS-004")));
    expect(txs.body).toEqual([expect.objectContaining({ type: "DEPOSIT", amount: "250.50", description: "Opening deposit" })]);

    const cd = await json(routes.accounts.POST(post({ accountType: "CD", initialBalance: "1000", annualRatePercent: "3", maturityDate: "2027-07-04" })));
    expect(cd.body).toMatchObject({ accountNumber: "TEST-CD-002", maturityDate: "2027-07-04", feeWaiverOverride: false });
  });

  it("validates fields", async () => {
    const create = (body: unknown) => json(routes.accounts.POST(post(body)));
    expect((await create({ accountType: "SAVINGS", initialBalance: "1", annualRatePercent: "1" })).body.error).toBe("Start a session first");
    await routes.start.POST();
    expect((await create({ accountType: "LOAN", initialBalance: "1", annualRatePercent: "1" })).body.error).toMatch(/Account type/);
    expect((await create({ accountType: "HYSA", initialBalance: "x", annualRatePercent: "1" })).status).toBe(400);
    expect((await create({ accountType: "HYSA", initialBalance: "1" })).body.error).toBe("Annual interest rate is required");
    expect((await create({ accountType: "HYSA", initialBalance: "1", annualRatePercent: "1.234" })).status).toBe(400);
    expect((await create({ accountType: "CD", initialBalance: "1", annualRatePercent: "1" })).body.error).toMatch(/Maturity date is required/);
    expect((await create({ accountType: "CD", initialBalance: "1", annualRatePercent: "1", maturityDate: "2027-01-04" })).body.error).toMatch(/after the current/);
    expect(await prisma.account.count()).toBe(6);
  });
});
