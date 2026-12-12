# Nymbus TimeShift Sandbox

> A proof-of-concept time-travel sandbox for testing scheduled banking jobs, built with Kiro's spec-driven workflow.

## Quick Start

Works the same for a person or an AI agent. Requires **Node.js 20.12 or newer** (`node --version`) and Git. No database server is needed; SQLite is a file in `data/`.

```bash
git clone https://github.com/Kneedham56/Nymbus-Time-Shift.git
cd Nymbus-Time-Shift
npm install
npm run dev
```

Open http://localhost:3000. You should see a red **SANDBOX ENVIRONMENT – TEST DATA ONLY** banner and **Monday, January 4, 2027 12:00 AM ET** in the header.

`npm run dev` does the setup itself: it creates `.env` from `.env.example`, creates `data/`, applies the database migration, and seeds the 6 test accounts if the database is empty.

**Windows PowerShell:** if you see "running scripts is disabled on this system", use `npm.cmd` in place of `npm` (for example `npm.cmd install`). You do not need to change the execution policy.

### Check that it works

```bash
npm test          # expect: Test Suites: 6 passed; Tests: 68 passed
npm run build     # expect: Compiled successfully
```

Then in the browser:

1. Test Results show **Not run**, because no time has passed.
2. Click **Start session**, then **+30 days**. The clock moves to Wednesday, February 3, 2027 and all three test cases show **PASS**. TEST-CD-001 shows $10,014.26 posted and $2.19 accrued.
3. Click an account to see its transactions. Deposit into a Savings or HYSA account and shift again; results still pass, because expected values include your deposit.
4. Click **End session and restore**. Everything returns to January 4.

Expected values for 30, 45, and 95 days are in [design.md](.kiro/specs/time-shift-sandbox/design.md#expected-values).

### Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Set up (if needed) and start the dev server on port 3000 |
| `npm test` | Unit and integration tests. Each test file uses its own `data/test-*.db`; the app database is not touched. |
| `npm run build` | Production build |
| `npm start` | Set up (if needed) and start the production server. Uses `$PORT` if set. |
| `npm run reset` | Delete `data/sandbox.db`, migrate, and reseed. Stop the dev server first on Windows, because the file is locked while it runs. The **Reset sandbox** button in the UI does the same without stopping the server. |

### Troubleshooting

| Symptom | Fix |
|---------|-----|
| "running scripts is disabled" (PowerShell) | Use `npm.cmd` instead of `npm` |
| `EPERM ... query_engine-windows.dll.node` during install | A dev server is still running and holds the file. Stop it and run `npm install` again. |
| Port 3000 in use | `npm run dev -- -p 3001` |
| "A time shift is running" and nothing is happening | The server stopped mid-shift. Stop the server and run `npm run reset`. |
| Page shows "Sandbox state not found" | Run `npm run reset` |

## Product

**Problem to solve:** Much of what a core banking system does runs on a schedule: daily interest, month-end posting, fees, CD maturity. Testing these by hand means waiting weeks or months of real time.

**Who it's for:** QA engineers and product managers at Nymbus who need to check scheduled behavior before a release.

**Why it matters:** A 3-month CD cycle can be checked in under a minute instead of three months.

**Key features**
- Six seeded TEST- accounts (CD, three Savings, two HYSA) starting Monday, January 4, 2027
- Sessions: start (snapshot), shift forward any number of days, end (exact restore)
- Daily jobs: referral bonus check, interest accrual, CD maturity; month-end jobs: interest posting, maintenance fees
- US federal holiday calendar 2024–2030 with Federal Reserve weekend rules
- Independent results checker for three test cases (CD interest, Savings fees, HYSA referral bonus), including your own deposits and withdrawals
- Deposits, withdrawals, and new accounts during a session
- Job log and a persistent error log; a failed day rolls back completely

**APIs integrated:** none. The sandbox is isolated by design (requirement 11).

## Project Structure

```
.kiro/specs/time-shift-sandbox/   requirements.md, design.md, tasks.md
.kiro/steering/                   project rules for Kiro
AGENTS.md                         short guide for AI coding agents
app/page.tsx                      main page (server) -> app/components/Sandbox.tsx (client)
app/api/                          route handlers
lib/dates.ts                      date math and banking calendar
lib/money.ts                      interest, rounding, dollar parsing and formatting
lib/jobs.ts                       the five scheduled jobs
lib/timeShiftEngine.ts            day loop, one transaction per day, failure logging
lib/resultsChecker.ts             independent expected-value calculation
lib/sessions.ts                   start / end / reset
lib/accounts.ts                   account views, deposit, withdraw, create
prisma/                           schema, migration, seed
scripts/setup.js, reset.js        database setup used by dev, start, and reset
__tests__/                        Jest tests
```

## Technical Decisions

- **Money** is BigInt micro-dollars ($1 = 1,000,000) so 90+ days of daily compounding loses no fractional cents. Rates are integer basis points.
- **Dates** are "YYYY-MM-DD" strings, and all date math is done in UTC, so the server's time zone never shifts a day.
- **Fixed start date** of January 4, 2027 (requirement 10.8) so every run produces the same numbers as the expected-values table.
- **One database transaction per simulated day**, so a failed job rolls back that day only and progress can be streamed.
- **The results checker** has its own interest, rounding, and fee code and never imports the job code, so it can catch bugs in the jobs.
- **Posting rounding** is half up to the cent and the leftover is carried, even when it is slightly negative. Replaying the rules showed this is the only variant that matches the expected-values table.

The full decision log is in [design.md](.kiro/specs/time-shift-sandbox/design.md#decision-log).

## Prototype Limits

This is a quick proof of concept. Before any production use, review the items in [design.md → Production Due Diligence](.kiro/specs/time-shift-sandbox/design.md#production-due-diligence), including the interest method, the hardcoded holiday calendar, the fixed start date and "12:00 AM ET" time, JSON snapshots, the single shared sandbox, and the lack of authentication.

## Deploy to Railway

The repo needs no Railway config file. Railway's builder detects the Next.js app, runs `npm run build`, and starts it with `npm start`, which applies the migration and seeds an empty database before starting the server.

1. In Railway, create a project and choose **Deploy from GitHub repo**, then pick this repository.
2. Add a **volume** to the service with mount path `/app/data`. Without it, the database is lost on every redeploy.
3. Under **Variables**, add `DATABASE_URL` = `file:/app/data/sandbox.db`.
4. Under **Settings → Networking**, click **Generate Domain**.
5. Deploy, then open the domain. You should see the same January 4, 2027 screen as locally.

Notes:
- Run one replica only. SQLite and the shift lock assume a single server.
- Anyone with the URL can use and reset the sandbox; there is no login.
- `npm start` was tested locally with an absolute `DATABASE_URL` and `PORT`. The Railway deploy itself has not been tested yet.

## Kiro Integration

Requirements, design, and tasks live in `.kiro/specs/time-shift-sandbox/`. Project rules for the agent live in `.kiro/steering/`. Development notes are in `docs/ai-log/`.

## Deliverables

- [x] Kiro spec artifacts (requirements, design, tasks)
- [x] Collaboration context logs
- [x] Working application (local)
- [ ] Live demo (Railway)
- [x] README with product thinking

---

Built with Kiro | Nymbus Take-Home Assessment
