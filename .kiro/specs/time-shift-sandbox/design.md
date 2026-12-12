# Design: TimeShift Sandbox

## Overview

The TimeShift Sandbox is a **proof-of-concept prototype** for testing scheduled banking jobs. QA engineers move the sandbox clock forward by days, weeks, or months and check that interest posting, fee assessment, and referral bonuses ran correctly, without waiting in real time.

**Key properties**
- One Next.js app with a SQLite database. Runs locally; a Railway deploy is optional.
- Session-based testing: start (snapshot), shift forward, end (restore).
- A results checker that recalculates expected values without using the job code.
- Money is BigInt micro-dollars ($1 = 1,000,000). Rates are Int basis points.
- Dates are "YYYY-MM-DD" text and never converted to the server's local time.

### Prototype scope

This build favors a quick, readable implementation over production hardening. Items marked **[Prototype]** in this document are simplifications that need further due diligence before any production use. They are collected in [Production Due Diligence](#production-due-diligence).

---

## Architecture

```
Browser (single page, app/page.tsx + client components)
   │  fetch
   ▼
Next.js API routes (app/api/*)
   │
   ├── lib/timeShiftEngine.ts   day loop, one DB transaction per day
   │      └── lib/jobs.ts       referral, accrual, maturity, posting, fees
   ├── lib/sessions.ts          start / end / reset
   ├── lib/resultsChecker.ts    independent expected values
   ├── lib/dates.ts             date math + banking calendar
   └── lib/money.ts             interest, rounding, dollar parsing
   │
   ▼
Prisma + SQLite (data/sandbox.db)
```

---

## Data Model

**Account**
- `id`, `accountNumber` (unique, must start with "TEST-")
- `accountType`: "CD" | "SAVINGS" | "HYSA"
- `postedBalanceMicroDollars`: BigInt
- `accruedInterestMicroDollars`: BigInt (may be slightly negative, see Interest Posting)
- `annualInterestRateBps`: Int (200 = 2.00%)
- `openingDate`, `maturityDate` (CDs only): "YYYY-MM-DD"
- `status`: "ACTIVE" | "MATURED"
- `feeWaiverOverride`: Boolean (Savings)
- `referralBonusActive`: Boolean (HYSA, set daily)
- `modified`: Boolean, true once the user deposits, withdraws, or creates the account during a session

**AccountLink**: `hysaAccountId` → `linkedAccountId`, unique pair.

**Transaction**
- `accountId`, `transactionType`: "DEPOSIT" | "WITHDRAWAL" | "INTEREST_CREDIT" | "MONTHLY_FEE"
- `amountMicroDollars`: BigInt (negative for withdrawals and fees, 0 for "No fee assessed")
- `balanceAfterMicroDollars`: BigInt, posted balance after this transaction (requirement 7.3)
- `transactionDate`: "YYYY-MM-DD", `description`, `createdAt`

**SandboxState** (one row, id = 1): `currentDate`, `sessionActive`, `timeShiftActive`, `snapshotId`.

**Snapshot**: `date`, `data` (JSON of accounts, links, transactions, job runs, clock).

**JobRun**: `jobName`, `sandboxDate`, `status` ("SUCCESS" | "FAILURE"), `errorMessage`. Unique on (jobName, sandboxDate).

Test results are calculated on request and not stored.

---

## Money & Rates

- $1.00 = 1,000,000n; $0.01 = 10,000n. All math in BigInt.
- Fee threshold $5,000 = 5,000,000,000n. Monthly fee $10 = 10,000,000n.
- Referral bonus: +10 bps.

**Daily interest** (truncates, no rounding during accrual):
```
dailyInterest = (posted + accrued) * rateBps / 3,650,000n
```
If posted + accrued ≤ 0, the day earns 0.

**Interest posting** (last banking day of month, or CD maturity):
```
postedAmount = (accrued + 5,000n) / 10,000n * 10,000n   // round half up to the cent
leftover     = accrued - postedAmount                     // carried to next period
```
The leftover can be negative by up to half a cent when accrued rounds up. It is carried as is. This was checked by replaying these rules against the Expected Values table: carrying the negative leftover reproduces all 18 values, clamping it at 0 does not. At CD maturity the leftover is discarded (accrued = 0).

Posting only runs when accrued > 0. An INTEREST_CREDIT transaction is written only when postedAmount > 0.

**Display**: amounts are shown in dollars, rounded half up to the cent. Posted balances are always whole cents; accrued interest is rounded for display only.

**Dollar input**: deposits, withdrawals, and new accounts take dollar text ("1234.56"). Empty text, non-numbers, negatives, and more than 2 decimals are rejected (`parseDollars`).

---

## Dates & Banking Calendar

- Clock starts at "2027-01-04" (Monday).
- Shifting to date D processes end of day for every date from the current date through D − 1, then sets the clock to D. Example: 2027-01-04 → 2027-02-03 processes Jan 4 through Feb 2 (30 days).
- The header shows the sandbox date with a fixed "12:00 AM ET" label (requirements 1.2, 7.7). **[Prototype]** There is no real time of day.
- Banking day: Monday–Friday and not a federal holiday.
- Holidays 2024–2030 are hardcoded (requirement 8.3). A holiday on Saturday stays on Saturday, so Friday is a banking day (8.5). A holiday on Sunday is observed Monday (8.6).
- Target dates must be after the current date and no later than 2030-12-31 (1.3, 1.4).

---

## Daily Processing

Each calendar day runs in one Prisma transaction. If any job throws, the whole day rolls back and the shift stops.

**Job order for each day**

1. **referral-check** (every day): HYSA with ≥ 3 linked accounts gets `referralBonusActive = true`, otherwise false.
2. **interest-accrual** (every day): for each ACTIVE account, add `dailyInterest` to accrued. HYSA uses rate + 10 bps when the flag is true. A CD does not accrue on its maturity day (4.8). Accounts accrue starting on their opening day (4.7).
3. **cd-maturity** (every day, any weekday or holiday): for each ACTIVE CD whose maturity date is today, post accrued interest, set accrued = 0, set status = "MATURED".
4. **interest-posting** (last banking day of the month only): post accrued interest for each ACTIVE account with accrued > 0, carrying the leftover.
5. **fee-assessment** (last banking day of the month only, after posting): for each ACTIVE Savings account, write one MONTHLY_FEE transaction:
   - Waiver on: amount $0, "No fee assessed – fee waiver active"
   - Posted ≥ $5,000: amount $0, "No fee assessed – balance at or above $5,000"
   - Otherwise: amount −$10, "Monthly Maintenance Fee"
   - If the fee makes the balance negative, the fee is still applied and a warning "Account balance is negative" is logged (9.5). This is not a job error.

**After the jobs**: write a SUCCESS JobRun row for each job that ran that day, and set the clock to the next day. Posting and fee jobs that did not run that day (not the last banking day) get no row.

**On failure**: the day rolls back. Outside the transaction, write a FAILURE JobRun row (job name, date, error with account number) and append the same line to `data/job-errors.log` (9.2). Warnings are appended to the same file. The shift stops and returns the error. Retrying the day overwrites the FAILURE row.

**One shift at a time**: `timeShiftActive` is set at the start and cleared at the end, including on failure. **[Prototype]** If the server process dies mid-shift the flag stays set; `npm run reset` clears it.

---

## Sessions

- **Start**: requires no active session. Saves a JSON snapshot of all accounts (including `modified`), links, transactions, job runs, and the clock. Sets `sessionActive = true`.
- **Continue**: choose a new target date and shift again. No restore.
- **End**: restores the snapshot exactly (same IDs, balances, `modified` flags, clock), deletes everything created during the session, deletes the snapshot, sets `sessionActive = false`.
- **Reset** (`npm run reset` or the Reset button): deletes all data and reseeds. Clock back to 2027-01-04.

Shifting, deposits, withdrawals, and creating accounts all require an active session, so ending the session always undoes them.

**[Prototype]** The snapshot is a single JSON blob. That is fine for a handful of accounts; a real system would use database-level snapshots.

---

## Seed Data

Start date 2027-01-04. Defined once in `prisma/seed.ts` and used by the app, `npm run reset`, the tests, and the results checker.

| Account | Type | Posted | Rate | Notes |
|---------|------|--------|------|-------|
| TEST-CD-001 | CD | $10,000.00 | 2.00% | Matures 2027-04-04 (a Sunday) |
| TEST-SAVINGS-001 | Savings | $5,500.00 | 0.50% | Fee pass |
| TEST-SAVINGS-002 | Savings | $3,000.00 | 0.50% | Fee charged |
| TEST-SAVINGS-003 | Savings | $1,000.00 | 0.50% | Fee waiver |
| TEST-HYSA-001 | HYSA | $5,000.00 | 4.00% | 3 links → bonus |
| TEST-HYSA-002 | HYSA | $5,000.00 | 4.00% | 2 links → no bonus |

Links: HYSA-001 → SAVINGS-001, -002, -003. HYSA-002 → SAVINGS-001, -002.

---

## Expected Values

Posted / accrued at each milestone, starting from a fresh seed. Integration tests must match these exactly. Never change a value here to make a test pass.

| Account | 30 days (2027-02-03) | 45 days (2027-02-18) | 95 days (2027-04-09) |
|---------|----------------------|----------------------|----------------------|
| TEST-CD-001 | 10,014.26 / 2.19 | 10,014.26 / 10.43 | 10,049.44 / 0.00 |
| TEST-SAVINGS-001 | 5,501.96 / 0.30 | 5,501.96 / 1.43 | 5,506.56 / 0.60 |
| TEST-SAVINGS-002 | 2,991.07 / 0.16 | 2,991.07 / 0.78 | 2,973.56 / 0.33 |
| TEST-SAVINGS-003 | 1,000.36 / 0.05 | 1,000.36 / 0.26 | 1,001.19 / 0.11 |
| TEST-HYSA-001 | 5,014.62 / 2.26 | 5,014.62 / 10.72 | 5,049.10 / 4.54 |
| TEST-HYSA-002 | 5,014.27 / 2.19 | 5,014.27 / 10.45 | 5,047.90 / 4.42 |

---

## Results Checker

`lib/resultsChecker.ts` recalculates expected values for each seeded account at the current sandbox date. Its inputs are the seed values in `prisma/seed.ts` plus the user's own DEPOSIT and WITHDRAWAL transactions. It never reads job output (interest credits, fees) as input.

- It has its own interest, rounding, maturity, and fee code. It does not import `lib/jobs.ts`, `lib/timeShiftEngine.ts`, or `lib/money.ts` (10.1, 10.4).
- It does use `lib/dates.ts` for the banking calendar. **[Prototype]** A calendar bug would affect both sides; the calendar has its own tests (task 2).
- A deposit or withdrawal dated D is applied before day D's end-of-day jobs, the same as in the sandbox. So a deposit changes the expected interest and fee, and the account is still checked (10.7). The HYSA referral bonus depends only on linked accounts, so deposits never change whether it applies.
- Before any day has been processed (clock at 2027-01-04), every case shows "Not run".
- Comparison is at the cent: posted balance and accrued interest rounded for display.
- Accounts the user created are not part of any test case. The `modified` flag is only a UI label now.

Test cases shown in the UI (10.2):

| Test case | Accounts |
|-----------|----------|
| 3-Month CD Interest Posting | TEST-CD-001 |
| Savings Maintenance Fee | TEST-SAVINGS-001, -002, -003 |
| HYSA Referral Bonus | TEST-HYSA-001, -002 |

Each row shows expected, actual, Pass/Fail/Not run, and a reason when values differ. A test case passes when every account in it passes.

---

## API

All responses are JSON. Money goes out as dollar strings ("10014.26") plus raw micro-dollar strings. Errors return `{ error: "message" }`.

| Method | Path | Purpose | Errors |
|--------|------|---------|--------|
| GET | /api/state | `{ currentDate, sessionActive, timeShiftActive }` | |
| POST | /api/sessions/start | Snapshot and start | 400 if a session is active |
| POST | /api/sessions/end | Restore and end | 400 if no session |
| POST | /api/reset | Delete all and reseed | 400 if a shift is running |
| POST | /api/time-shift | Body `{ targetDate }`. Streams one JSON line per day: `{ date, day, totalDays }`, then `{ done, finalDate, days, jobsRun }` or `{ error, jobName, date, accountNumber }` | 400: no session, bad or past date, beyond 2030, shift running |
| GET | /api/accounts | All accounts with posted, accrued, total, links | |
| POST | /api/accounts | Body `{ accountType, initialBalance, annualRatePercent, maturityDate?, feeWaiverOverride? }` | 400: no session, invalid fields |
| GET | /api/accounts/:number/transactions | Transaction history | 404 |
| POST | /api/accounts/:number/deposit | Body `{ amount: "100.00" }` | 400: no session, CD not matured, bad amount |
| POST | /api/accounts/:number/withdraw | Body `{ amount: "50.00" }` | 400: as deposit, or amount > posted balance |
| GET | /api/test-results | Results checker output | |
| GET | /api/job-runs | Last 100 job runs, newest first (9.4) | |

**[Prototype]** No authentication. Anyone who can reach the server can reset it.

---

## UI

One page.

```
SANDBOX ENVIRONMENT – TEST DATA ONLY
TimeShift Sandbox            Monday, January 4, 2027 12:00 AM ET

[Start Session] [End Session] [Reset]
Target date [2027-02-03] [Shift]   Quick: [+30] [+45] [+95]
Progress: 2027-01-20  16 / 30 days (53%)

Accounts                                     [+ Create Account]
TEST-CD-001       CD       $10,014.26  Active
...
(click a row for detail: fields, links, transactions, Deposit / Withdraw)

Test Results
3-Month CD Interest Posting   PASS
  TEST-CD-001  expected 10,014.26 / 2.19  actual 10,014.26 / 2.19  Pass
...

Job Log (last 100)
```

Indicators: "Matured" (4.9), "Fee Waiver Active" (5.8), "Referral Bonus Active: +0.10% annual interest rate" (6.12). Loading, empty, and error states are plain text.

---

## Error Handling

- **Input errors (400)**: bad target date, no active session, shift already running, CD deposit/withdraw before maturity ("Deposits and withdrawals are not allowed on CDs until maturity."), invalid amount or account fields, withdrawal above posted balance.
- **Job errors**: any exception inside a job (missing data, constraint violation). The day rolls back. The response names the job, date, account, and error (9.1). Logged to JobRun and `data/job-errors.log`.
- **Warnings**: negative balance after a fee. The fee is applied and the warning is logged. Not an error.
- **System errors (500)**: database unavailable. The page shows the real error message, never a default date.

---

## Testing

Jest with the node environment. Integration tests use a separate `data/test.db`.

- Unit: calendar, date math, interest, rounding, dollar parsing (task 2).
- Integration (task 3): 30, 45, and 95-day shifts match the Expected Values table; 30 + 15 days equals 45 days; a forced job failure rolls back the whole day and writes a FAILURE row; the results checker agrees with the table.
- Sessions (task 4): start → deposit → shift → end restores everything exactly.
- API (task 5): a full session through the route handlers.

---

## Railway Deployment (optional)

- `DATABASE_URL=file:/app/data/sandbox.db`, persistent volume at `/app/data`.
- No Railway config file: Railway's default builder detects Next.js. Build `npm run build`; `npm start` runs `scripts/setup.js` (migrate, seed if empty) and then `next start`, which reads `$PORT`.
- `prisma` and `tsx` are runtime dependencies because `npm start` uses them.
- One replica only.
- **[Prototype]** All visitors share one sandbox and one session.

---

## Production Due Diligence

These were simplified for the prototype and need review before production use:

1. **Interest method**: actual/365 daily compounding with truncation, half-up posting, and negative leftover carry. Banks differ (actual/360, leap-year handling, rounding direction). Confirm with product and compliance.
2. **Holiday calendar**: hardcoded 2024–2030. Production needs an official, updatable source.
3. **Time zones**: one fixed "12:00 AM ET" label; no intraday processing or cutoff times.
4. **Fee basis**: end-of-month posted balance, not average daily balance.
5. **Snapshots**: JSON blob in one table; does not scale. Use database snapshots or per-session schemas.
6. **Concurrency**: one shared sandbox, one shift at a time, flag-based lock that can get stuck if the process dies.
7. **Security**: no authentication or authorization; reset is open to anyone.
8. **Results checker independence**: shares the calendar module with the jobs.
9. **Database**: SQLite. A Nymbus integration would move to the core's database and job framework.
10. **Error log**: a plain text file; production needs structured logging and alerting.

---

## Future: Nymbus Core Integration

1. Swap the Prisma datasource for the core database.
2. Replace `lib/jobs.ts` with Nymbus job definitions behind the same interface.
3. Replace API routes with Nymbus service clients and the UI with Nymbus components.

The time-shift engine and calendar logic carry over.

## Future: AI Prompts and MCP

Natural language commands ("shift 6 months, depositing $500 on the 1st") and MCP tools (`timeshift_execute_shift`, `timeshift_get_results`) for CI pipelines. Out of scope for the MVP.

---

## Decision Log

| Decision | Chosen | Rejected | Reason |
|----------|--------|----------|--------|
| Framework | Next.js 15 App Router | Separate frontend/backend | One app, one deploy |
| Database | SQLite | PostgreSQL | Zero config for a prototype |
| Processing | One transaction per day | One transaction for the whole shift | Progress reporting, clean rollback per day |
| Money | BigInt micro-dollars | Integer cents | No fractional-cent loss over 90+ days |
| Rates | Int basis points | Floating-point percent | Exact |
| Posting | Half up, carry leftover (may be negative) | Clamp leftover at 0 | Matches the Expected Values table |
| Progress | Streamed JSON lines from one POST | Polling, WebSockets | Least code |
| Test results | Calculated on request | Stored table | Nothing to clean up |
| Session image | JSON snapshot | Database backup | Simple for 6 accounts |
| Calendar | Hardcoded 2024–2030 | Federal Reserve API | MVP scope |

---

## Planned

| Component | Status | Notes |
|-----------|--------|-------|
| Session Management | Planned | Start, continue, end, reset |
| Time Shift Engine | Planned | Day loop, per-day transaction, rollback |
| Scheduled Jobs | Planned | Referral, accrual, maturity, posting, fees |
| Banking Calendar | Planned | Hardcoded holidays 2024–2030 |
| Account Management | Planned | View, create, deposit, withdraw |
| Results Checker | Planned | Independent recalculation including user deposits and withdrawals |
| API | Planned | Routes listed above |
| UI | Planned | Single page |
| Error Handling | Planned | Rollback, FAILURE rows, error log file |
| Testing | Planned | Unit and integration |
| Railway Deployment | Planned | Optional |
