import type { PrismaClient } from "@prisma/client";
import { seed } from "../prisma/seed";
import { InputError } from "./errors";
import type { Tx } from "./jobs";

// [Prototype] The whole sandbox is saved as one JSON blob.
type SnapshotData = {
  currentDate: string;
  accounts: unknown[];
  links: unknown[];
  transactions: unknown[];
  jobRuns: unknown[];
};

const DATE_KEYS = new Set(["createdAt", "updatedAt"]);

function toJson(data: SnapshotData): string {
  return JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? { $bigint: v.toString() } : v));
}

function fromJson(text: string): SnapshotData {
  return JSON.parse(text, (k, v) => {
    if (v && typeof v === "object" && typeof v.$bigint === "string") return BigInt(v.$bigint);
    if (DATE_KEYS.has(k) && typeof v === "string") return new Date(v);
    return v;
  });
}

async function getState(tx: Tx | PrismaClient) {
  const state = await tx.sandboxState.findUnique({ where: { id: 1 } });
  if (!state) throw new InputError("Sandbox is not seeded. Run npm run reset.");
  return state;
}

/** Throws unless a session is active and no shift is running. */
export async function requireSession(tx: Tx | PrismaClient) {
  const state = await getState(tx);
  if (!state.sessionActive) throw new InputError("Start a session first");
  if (state.timeShiftActive) throw new InputError("A time shift is running");
  return state;
}

async function deleteSandboxData(tx: Tx) {
  await tx.transaction.deleteMany();
  await tx.accountLink.deleteMany();
  await tx.account.deleteMany();
  await tx.jobRun.deleteMany();
}

/** 1.1: saves a snapshot of all data and the clock, then marks the session active. */
export async function startSession(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const state = await getState(tx);
    if (state.sessionActive) throw new InputError("A session is already active. End it first.");
    if (state.timeShiftActive) throw new InputError("A time shift is running");

    const data: SnapshotData = {
      currentDate: state.currentDate,
      accounts: await tx.account.findMany(),
      links: await tx.accountLink.findMany(),
      transactions: await tx.transaction.findMany(),
      jobRuns: await tx.jobRun.findMany(),
    };
    const snap = await tx.snapshot.create({ data: { date: state.currentDate, data: toJson(data) } });
    await tx.sandboxState.update({ where: { id: 1 }, data: { sessionActive: true, snapshotId: snap.id } });
  });
}

/** 1.7: restores the snapshot exactly and ends the session. */
export async function endSession(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const state = await getState(tx);
    if (!state.sessionActive) throw new InputError("No active session");
    if (state.timeShiftActive) throw new InputError("A time shift is running");
    if (!state.snapshotId) throw new Error("Session has no snapshot to restore");

    const snap = await tx.snapshot.findUnique({ where: { id: state.snapshotId } });
    if (!snap) throw new Error(`Snapshot ${state.snapshotId} not found`);
    const data = fromJson(snap.data);

    await deleteSandboxData(tx);
    // createMany with the saved rows keeps the same IDs and timestamps.
    await tx.account.createMany({ data: data.accounts as never });
    await tx.accountLink.createMany({ data: data.links as never });
    await tx.transaction.createMany({ data: data.transactions as never });
    await tx.jobRun.createMany({ data: data.jobRuns as never });
    await tx.sandboxState.update({
      where: { id: 1 },
      data: { currentDate: data.currentDate, sessionActive: false, snapshotId: null },
    });
    await tx.snapshot.deleteMany();
  });
}

/** Deletes everything and reseeds. The clock goes back to 2027-01-04. */
export async function resetSandbox(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await deleteSandboxData(tx);
    await tx.snapshot.deleteMany();
    await tx.sandboxState.deleteMany();
  });
  await seed(prisma);
}
