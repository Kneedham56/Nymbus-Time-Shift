import type { PrismaClient } from "@prisma/client";
import { seed } from "../prisma/seed";
import { createTestDb, resetAndSeed } from "./helpers/testDb";

let prisma: PrismaClient;

beforeAll(() => {
  prisma = createTestDb("test-setup");
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
});

beforeEach(async () => {
  await resetAndSeed(prisma);
});

describe("Task 1: seed", () => {
  it("creates 6 accounts", async () => {
    expect(await prisma.account.count()).toBe(6);
  });

  it("creates 5 links", async () => {
    expect(await prisma.accountLink.count()).toBe(5);
  });

  it("links each HYSA to the right savings accounts", async () => {
    const links = await prisma.accountLink.findMany({
      include: { hysaAccount: true, linkedAccount: true },
    });
    const linkedTo = (hysa: string) =>
      links
        .filter((l) => l.hysaAccount.accountNumber === hysa)
        .map((l) => l.linkedAccount.accountNumber)
        .sort();

    expect(linkedTo("TEST-HYSA-001")).toEqual(["TEST-SAVINGS-001", "TEST-SAVINGS-002", "TEST-SAVINGS-003"]);
    expect(linkedTo("TEST-HYSA-002")).toEqual(["TEST-SAVINGS-001", "TEST-SAVINGS-002"]);
  });

  it("sets the clock to 2027-01-04", async () => {
    const state = await prisma.sandboxState.findUnique({ where: { id: 1 } });
    expect(state?.currentDate).toBe("2027-01-04");
  });

  it("adds nothing when seeded twice", async () => {
    const created = await seed(prisma);
    expect(created).toBe(false);
    expect(await prisma.account.count()).toBe(6);
    expect(await prisma.accountLink.count()).toBe(5);
    expect(await prisma.sandboxState.count()).toBe(1);
  });

  it("gives every account a number starting with TEST-", async () => {
    const accounts = await prisma.account.findMany();
    expect(accounts.length).toBe(6);
    for (const a of accounts) {
      expect(a.accountNumber.startsWith("TEST-")).toBe(true);
    }
  });

  it("stores $10,000 as BigInt micro-dollars without overflow", async () => {
    const cd = await prisma.account.findUnique({ where: { accountNumber: "TEST-CD-001" } });
    expect(cd?.postedBalanceMicroDollars).toBe(10_000_000_000n);
  });
});
