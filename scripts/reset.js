const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const dataDir = path.join(__dirname, "..", "data");
const dbPath = path.join(dataDir, "sandbox.db");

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
