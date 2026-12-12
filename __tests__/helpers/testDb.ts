import { PrismaClient } from "@prisma/client";
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { seed } from "../../prisma/seed";

/**
 * Creates a fresh, migrated SQLite database at data/<name>.db for one test file.
 * Jest runs files in parallel, so each file uses its own database.
 */
export function createTestDb(name: string): PrismaClient {
  const file = path.join(__dirname, "..", "..", "data", `${name}.db`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const f of [file, `${file}-journal`]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  // Relative to the prisma folder, like .env.
  const url = `file:../data/${name}.db`;
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url } });
  return new PrismaClient({ datasources: { db: { url } } });
}

/** Deletes all rows and reseeds. */
export async function resetAndSeed(prisma: PrismaClient): Promise<void> {
  await prisma.transaction.deleteMany();
  await prisma.accountLink.deleteMany();
  await prisma.account.deleteMany();
  await prisma.jobRun.deleteMany();
  await prisma.snapshot.deleteMany();
  await prisma.sandboxState.deleteMany();
  await seed(prisma);
}

/** Dollars rounded half up to the cent, written independently of the app code. */
export function cents(micro: bigint): string {
  const neg = micro < 0n;
  const c = ((neg ? -micro : micro) + 5_000n) / 10_000n;
  return `${neg && c > 0n ? "-" : ""}${(c / 100n).toLocaleString("en-US")}.${String(c % 100n).padStart(2, "0")}`;
}
