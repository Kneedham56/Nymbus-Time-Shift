// Runs before `npm run dev` and `npm start`: prepare .env and data/, migrate, seed if empty.
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const root = path.join(__dirname, "..");
const envPath = path.join(root, ".env");
const envExamplePath = path.join(root, ".env.example");

// Local runs use .env. Hosted runs (Railway) set DATABASE_URL directly, so no .env is written.
if (!process.env.DATABASE_URL && !fs.existsSync(envPath)) {
  fs.copyFileSync(envExamplePath, envPath);
  console.log("Created .env from .env.example");
}

// Load .env into this process so the seed (a child process) gets DATABASE_URL.
// The Prisma client only reads .env on its own if .env existed when it was generated,
// which is not the case on a fresh clone. Existing variables are not overridden.
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);

// Default database location (DATABASE_URL="file:../data/sandbox.db" is relative to prisma/).
fs.mkdirSync(path.join(root, "data"), { recursive: true });

console.log("Running migrations...");
try {
  execSync("npx prisma migrate deploy", { stdio: "inherit", cwd: root });
} catch (e) {
  console.error("Migrations failed:", e.message);
  process.exit(1);
}

console.log("Seeding database...");
try {
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit", cwd: root });
} catch (e) {
  console.error("Seed failed:", e.message);
  process.exit(1);
}
