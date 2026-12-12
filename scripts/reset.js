const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

// Deletes the local database (data/sandbox.db), migrates, and reseeds.
const root = path.join(__dirname, "..");
const dataDir = path.join(root, "data");
const dbPath = path.join(dataDir, "sandbox.db");
const envPath = path.join(root, ".env");

if (!process.env.DATABASE_URL && !fs.existsSync(envPath)) {
  fs.copyFileSync(path.join(root, ".env.example"), envPath);
  console.log("Created .env from .env.example");
}
// Pass DATABASE_URL to the seed process (see scripts/setup.js).
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);

fs.mkdirSync(dataDir, { recursive: true });

// Delete the database file
if (fs.existsSync(dbPath)) {
  fs.unlinkSync(dbPath);
  console.log("Deleted database");
}

// Delete journal file if it exists
const journalPath = `${dbPath}-journal`;
if (fs.existsSync(journalPath)) {
  fs.unlinkSync(journalPath);
}

// Reapply migrations
console.log("Reapplying migrations...");
try {
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    cwd: path.join(__dirname, ".."),
  });
} catch (e) {
  console.error("Migration failed:", e.message);
  process.exit(1);
}

// Seed database
console.log("Seeding database...");
try {
  execSync("npx tsx prisma/seed.ts", {
    stdio: "inherit",
    cwd: path.join(__dirname, ".."),
  });
} catch (e) {
  console.error("Seed failed:", e.message);
  process.exit(1);
}

console.log("Reset complete");
