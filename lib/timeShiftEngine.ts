import fs from "fs";
import path from "path";
import type { PrismaClient } from "@prisma/client";
import { addDays, CALENDAR_LAST_YEAR, isInCalendarRange, isValidDate } from "./dates";
import { JOBS, type JobName } from "./jobs";
import { InputError, JobError, errorMessage } from "./errors";

export type ShiftProgress = { date: string; day: number; totalDays: number };
export type ShiftResult = { finalDate: string; days: number; jobsRun: number };

const DAY_TIMEOUT_MS = 30_000;

function logPath(): string {
  return process.env.JOB_LOG_PATH ?? path.join(process.cwd(), "data", "job-errors.log");
}

/** Appends a line to the persistent job log (9.2, 9.5). */
export function appendJobLog(level: "ERROR" | "WARN", message: string): void {
  const file = logPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${new Date().toISOString()} ${level} ${message}\n`);
}

function daysBetween(from: string, to: string): number {
  let n = 0;
  for (let d = from; d < to; d = addDays(d, 1)) n++;
  return n;
}

/** Checks the request and returns the number of days to process. */
export async function validateShift(prisma: PrismaClient, targetDate: string): Promise<{ currentDate: string; totalDays: number }> {
  if (typeof targetDate !== "string" || !isValidDate(targetDate)) {
    throw new InputError("Target date must be a real date in YYYY-MM-DD format");
  }
  const state = await prisma.sandboxState.findUnique({ where: { id: 1 } });
  if (!state) throw new InputError("Sandbox is not seeded. Run npm run reset.");
  if (!state.sessionActive) throw new InputError("Start a session before shifting time");
  if (state.timeShiftActive) throw new InputError("A time shift is already running");
  if (targetDate <= state.currentDate) throw new InputError("Target date must be in the future");
  if (!isInCalendarRange(targetDate)) {
    throw new InputError(`Target date is beyond the available holiday calendar (ends ${CALENDAR_LAST_YEAR}-12-31)`);
  }
  return { currentDate: state.currentDate, totalDays: daysBetween(state.currentDate, targetDate) };
}

/** Processes one day in a single transaction. Returns how many jobs ran. */
async function processDay(prisma: PrismaClient, date: string): Promise<number> {
  const warnings: string[] = [];
  let currentJob: JobName = JOBS[0].name;

  try {
    const jobsRun = await prisma.$transaction(
      async (tx) => {
        let count = 0;
        for (const job of JOBS) {
          if (!job.runsOn(date)) continue;
          currentJob = job.name;
          const done = await tx.jobRun.findUnique({
            where: { jobName_sandboxDate: { jobName: job.name, sandboxDate: date } },
          });
          if (done?.status === "SUCCESS") continue;

          await job.run({ tx, date, warn: (m) => warnings.push(m) });
          await tx.jobRun.upsert({
            where: { jobName_sandboxDate: { jobName: job.name, sandboxDate: date } },
            update: { status: "SUCCESS", errorMessage: null },
            create: { jobName: job.name, sandboxDate: date, status: "SUCCESS" },
          });
          count++;
        }
        await tx.sandboxState.update({ where: { id: 1 }, data: { currentDate: addDays(date, 1) } });
        return count;
      },
      { timeout: DAY_TIMEOUT_MS }
    );
    for (const w of warnings) appendJobLog("WARN", w);
    return jobsRun;
  } catch (e) {
    // The day has rolled back. Record the failure outside the transaction.
    const err = e instanceof JobError ? e : new JobError(currentJob, date, null, errorMessage(e));
    await prisma.jobRun.upsert({
      where: { jobName_sandboxDate: { jobName: err.jobName, sandboxDate: date } },
      update: { status: "FAILURE", errorMessage: err.message },
      create: { jobName: err.jobName, sandboxDate: date, status: "FAILURE", errorMessage: err.message },
    });
    appendJobLog("ERROR", err.message);
    throw err;
  }
}

/**
 * Shifts the sandbox clock to targetDate, processing every day from the
 * current date through targetDate - 1. Stops at the first failed day.
 */
export async function shiftTo(
  prisma: PrismaClient,
  targetDate: string,
  onProgress?: (p: ShiftProgress) => void
): Promise<ShiftResult> {
  const { currentDate, totalDays } = await validateShift(prisma, targetDate);

  // Take the lock only if nobody else holds it.
  const locked = await prisma.sandboxState.updateMany({
    where: { id: 1, timeShiftActive: false },
    data: { timeShiftActive: true },
  });
  if (locked.count !== 1) throw new InputError("A time shift is already running");

  let jobsRun = 0;
  let day = 0;
  try {
    for (let date = currentDate; date < targetDate; date = addDays(date, 1)) {
      jobsRun += await processDay(prisma, date);
      day++;
      onProgress?.({ date, day, totalDays });
    }
  } finally {
    await prisma.sandboxState.update({ where: { id: 1 }, data: { timeShiftActive: false } });
  }
  return { finalDate: targetDate, days: day, jobsRun };
}
