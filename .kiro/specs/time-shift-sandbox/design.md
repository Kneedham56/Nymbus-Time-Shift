# Design: TimeShift Sandbox

## Overview

The TimeShift Sandbox is a prototype time-travel testing environment for banking scheduled operations. It allows QA engineers to accelerate the sandbox clock forward by days, weeks, or months and validate that interest posting, fee assessment, and referral bonuses execute correctly without waiting in real time.

**Key Properties:**
- Single-instance demo on Railway with persistent SQLite database
- Session-based testing: start snapshot, shift forward, end to restore
- Independent test validation that never imports the job code
- Accounts stored with BigInt micro-dollars ($1 = 1,000,000)
- All dates as "YYYY-MM-DD" text strings, never converted to system time

---

## Architecture

```
┌─────────────────────────────────────┐
│      React / Next.js App            │
├─────────────────────────────────────┤
│  UI Components     API Routes       │
│  (account list,    (/api/*)         │
│   session, time    (REST)           │
│   shift, results)                   │
└────────┬────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────┐
│   Time Shift Engine                 │
│   - Day iterator                    │
│   - Job orchestrator                │
│   - Transaction wrapper             │
└────────┬────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────┐
│   Scheduled Jobs (Daily & Monthly)  │
│   - Interest accrual                │
│   - Referral check                  │
│   - Interest posting                │
│   - Fee assessment                  │
│   - CD maturity handling            │
└────────┬────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────┐
│   Prisma ORM + SQLite               │
└─────────────────────────────────────┘
```

---

## Data Model

### Core Tables

**Account**
- `id`: string (cuid)
- `accountNumber`: string (unique, starts "TEST-")
- `accountType`: string ("CD", "SAVINGS", "HYSA")
- `postedBalanceMicroDollars`: BigInt
- `accruedInterestMicroDollars`: BigInt
- `annualInterestRateBps`: Int (basis points, e.g. 200 = 2.00%)
- `openingDate`: string ("YYYY-MM-DD")
- `maturityDate`: string ("YYYY-MM-DD", NULL for non-CDs)
- `status`: string ("ACTIVE", "MATURED")
- `feeWaiverOverride`: boolean (Savings only)
- `referralBonusActive`: boolean (HYSA only, computed daily)
- `modified`: boolean (true if user manually changed it during session)

**AccountLink**
- `id`: string (cuid)
- `hysaAccountId`: string (foreign key)
- `linkedAccountId`: string (foreign key)
- Unique constraint on (hysaAccountId, linkedAccountId)

**Transaction**
- `id`: string (cuid)
- `accountId`: string (foreign key)
- `transactionType`: string ("DEPOSIT", "WITHDRAWAL", "INTEREST_CREDIT", "MONTHLY_FEE")
- `amountMicroDollars`: BigInt
- `transactionDate`: string ("YYYY-MM-DD")
- `description`: string

**SandboxState** (single row, id=1)
- `currentDate`: string ("YYYY-MM-DD")
- `sessionActive`: boolean
- `timeShiftActive`: boolean
- `snapshotId`: string (FK to Snapshot, nullable)

**Snapshot**
- `id`: string (cuid)
- `date`: string ("YYYY-MM-DD", when taken)
- `data`: string (JSON: accounts, links, transactions, jobs, currentDate)

**JobRun**
- `id`: string (cuid)
- `jobName`: string
- `sandboxDate`: string ("YYYY-MM-DD")
- `status`: string ("SUCCESS", "FAILURE")
- `errorMessage`: string (nullable)
- Unique constraint on (jobName, sandboxDate): prevents duplicate execution

---

## Money & Rates

**BigInt Micro-Dollars**
- $1.00 = 1,000,000n
- $0.01 = 10,000n
- Do all arithmetic in micro-dollars with BigInt. Never convert to Number for calculations.

**Interest Rates**
- Stored as Int basis points
- 200 = 2.00%, 50 = 0.50%, 410 = 4.10%

**Daily Interest Calculation**
```
dailyInterest = (posted + accrued) * rateBps / 3650000n
```
Result is always a BigInt (since rateBps is an integer). No rounding during accrual.

**Interest Posting**
When posting accrued interest (last banking day of month, or CD maturity):
```
centsToPost = (accrued + 5000n) / 10000n       // Round half up: 5000 = 0.5 cents
postedMicroDollars = centsToPost * 10000n
leftover = accrued - postedMicroDollars         // Carry to next period
posted = posted + postedMicroDollars
accrued = leftover
```
At CD maturity, also set `accrued = 0n` (discard leftover).

**Fee Threshold & Amount**
- Threshold: $5,000 = 5000000000n
- Monthly fee: $10 = 10000000n

**Zero or Negative Principal**
If posted + accrued ≤ 0, that day earns no interest (dailyInterest = 0n).

---

## Dates

All sandbox dates are stored and transmitted as "YYYY-MM-DD" text strings. The clock starts at "2027-01-04" (Monday).

**Time Shift Semantics**
- Shifting to date D processes end-of-day for dates [current, current+1, ..., D-1], then sets clock to D.
- Example: shift from "2027-01-04" to "2027-02-03" processes Jan 4 through Feb 2 (30 days) and lands on Feb 3.

**UI Display**
- Header shows "2027-01-04 12:00 AM ET"
- Do not convert to other time zones.

**Banking Days**
- Monday–Friday, excluding US federal holidays (hardcoded for 2024–2030)
- Interest accrues every calendar day (including weekends and holidays)
- Jobs (posting, fees) run only on banking days, except CD maturity (runs on any day)

---

## Daily Processing

Each calendar day is one Prisma transaction. If any job fails, the entire day rolls back and the shift stops.

**Job Execution Order (Every Calendar Day)**

1. **Referral Bonus Check** (all days)
   - For each HYSA: count linked accounts
   - If count ≥ 3, set `referralBonusActive = true`; else set to `false`
   
2. **Interest Accrual** (all days)
   - For each ACTIVE account: `dailyInterest = (posted + accrued) * rateBps / 3650000n`
   - For HYSA with `referralBonusActive = true`: add 10 bps to rateBps
   - If posted + accrued ≤ 0, skip accrual for that day
   - Skip accrual on CD maturity day
   - `accrued = accrued + dailyInterest`

3. **CD Maturity Check** (all days)
   - For each CD where today == maturityDate:
     - Post accrued interest (centsToPost, leftover, discard leftover)
     - Set `status = "MATURED"` and `accrued = 0n`

4. **Monthly Interest Posting** (last banking day of month only)
   - For each ACTIVE account with accrued > 0:
     - Post accrued interest (apply rounding rule, carry leftover)

5. **Monthly Fee Assessment** (last banking day of month only, after posting)
   - For each SAVINGS account:
     - If `feeWaiverOverride = true`, skip
     - Else if `posted < 5000000000n`, deduct 10000000n and create transaction

**After All Jobs**
- Update SandboxState.currentDate to next day
- Record all job runs in JobRun table (one row per job per date, with status SUCCESS or FAILURE)

**Failure & Rollback**
- If any job fails during the transaction, Prisma rolls back the entire day
- After rollback, save a failure record outside the transaction with real job name, date, account, and error
- Stop the shift and return the error to the client
- Retrying the same day replaces the failure record; SUCCESS records prevent re-execution

---

## Sessions

**Start Session**
- Snapshot: serialize all accounts, links, transactions, job records, current date, and each account's `modified` flag
- Store in Snapshot table as JSON
- Set SandboxState: sessionActive=true, snapshotId=new ID

**Continue Session**
- Select new target date and shift forward
- Do not restore snapshot

**End Session**
- Restore snapshot: recreate all accounts, links, transactions, job records, and date, preserving each account's `modified` flag
- Clear SandboxState: sessionActive=false, snapshotId=NULL
- Delete job records and test results created during this session
- Delete Snapshot record

**Reset** (local and demo)
- End any active session
- Delete all accounts, links, transactions, job records, test results
- Reload seed data
- Set clock to "2027-01-04"

---

## Seed Data

**Sandbox Start Date**: "2027-01-04"

| Account | Type | Posted | Accrued | Rate | Maturity |
|---------|------|--------|---------|------|----------|
| TEST-CD-001 | CD | $10,000.00 | $0.00 | 2.00% | 2027-04-04 |
| TEST-SAVINGS-001 | Savings | $5,500.00 | $0.00 | 0.50% | — |
| TEST-SAVINGS-002 | Savings | $3,000.00 | $0.00 | 0.50% | — |
| TEST-SAVINGS-003 | Savings | $1,000.00 | $0.00 | 0.50% | (waiver) |
| TEST-HYSA-001 | HYSA | $5,000.00 | $0.00 | 4.00% | — (3 linked) |
| TEST-HYSA-002 | HYSA | $5,000.00 | $0.00 | 4.00% | — (2 linked) |

HYSA Links:
- TEST-HYSA-001 → TEST-SAVINGS-001, TEST-SAVINGS-002, TEST-SAVINGS-003
- TEST-HYSA-002 → TEST-SAVINGS-001, TEST-SAVINGS-002

---

## Expected Values

Use this table in all examples and mockups. Rows show (posted / accrued) for each account at each milestone.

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

A separate validation module that:
1. Imports neither the job code nor the money helpers
2. Accepts an account and sandbox date
3. Recalculates expected posted balance and accrued interest from seed values, using the same posting dates and rounding rules
4. Compares expected vs. actual

For each seeded account, the checker:
- If `modified = false`, displays expected vs. actual with pass/fail
- If `modified = true`, displays "Not checked" (user manually changed the account)

---

## API Endpoints

**GET /api/sandbox/state**
- Returns: `{ currentDate: "2027-01-04", sessionActive: boolean, timeShiftActive: boolean }`

**POST /api/sessions/start**
- Saves snapshot, sets sessionActive=true
- Error 400 if session already active

**POST /api/sessions/end**
- Restores snapshot, sets sessionActive=false
- Error 400 if no active session

**POST /api/time-shift**
- Body: `{ targetDate: "2027-02-03" }`
- Streams Server-Sent Events (progress updates)
- Error 400 if no session, target in past, beyond calendar, or shift already running
- Error 500 if job fails (includes job name, date, error)

**GET /api/accounts**
- Returns all accounts with current posted, accrued, total balance

**GET /api/accounts/:accountNumber/transactions**
- Returns transaction history for account

**POST /api/accounts/:accountNumber/deposit**
- Body: `{ amountCents: 100000 }` (note: cents not micro-dollars)
- Sets `modified=true`

**POST /api/accounts/:accountNumber/withdraw**
- Body: `{ amountCents: 50000 }`
- Sets `modified=true`

**POST /api/accounts**
- Body: `{ accountType, initialBalanceCents, annualInterestRate, feeWaiverOverride? }`
- Creates new account
- Requires active session

**GET /api/test-results**
- Returns validation results for each seeded account

**POST /api/reset-demo**
- Local and demo only; clears and reseeds

---

## UI Layout

```
┌─────────────────────────────────────────┐
│ TimeShift Sandbox  |  2027-01-04 12 AM  │
│ SANDBOX – TEST DATA ONLY                │
├─────────────────────────────────────────┤
│                                         │
│ [Start Session] [Continue] [End]        │
│ Target: [________] [Shift to Date]      │
│ Progress: 0 / 0 days (0%)               │
│                                         │
│ Accounts              [+ Create]        │
│ TEST-CD-001       CD   $10,049.44 ✓     │
│ TEST-SAVINGS-001  Sav  $5,506.56 ✓      │
│ ... (5 more)                            │
│                                         │
│ Test Results                            │
│ ✓ 3-Month CD                            │
│ ✓ Savings Fees                          │
│ ✓ HYSA Bonus                            │
│                                         │
└─────────────────────────────────────────┘
```

---

## Error Handling

**Input Errors** (HTTP 400)
- Target date in past, equal to current, or beyond holiday calendar
- Session not active when needed
- Time shift already in progress
- CD withdraw before maturity
- Invalid account type or amount

**Job Errors** (HTTP 500)
- Account not found during job execution
- Balance goes negative
- Database constraint violation
- Response includes job name, date, account, error message

**System Errors** (HTTP 500)
- Database connection failure
- Transaction timeout
- Snapshot serialization failure

Rollback: Each day wrapped in Prisma transaction; failure rolls back entire day automatically.

---

## Testing

**Unit Tests** (Jest)
- Banking calendar: holiday calculations, last banking day
- Interest calculations: daily rate, posting rounding, leftover carry
- Fee logic: threshold, waiver override
- Referral bonus: activation at ≥3 linked accounts

**Integration Tests**
- 30-day shift: one interest post (Jan 29), one fee (if applicable)
- 45-day shift: one post (Jan 29), no post (mid-month), no fees mid-month
- 95-day shift: CD maturity on Apr 4, final post regardless of day of week
- Idempotence: 30+15 day shift == 45-day shift
- Session restore: end session returns all state to pre-session values
- Failed job rollback: partial day rolls back, failure recorded outside transaction

**Test Database**: Separate SQLite test.db, seeded before each suite.

---

## Railway Deployment

**Environment**
```
DATABASE_URL=file:/app/data/sandbox.db
NODE_ENV=production
```

**Build**: `npm run build`

**Start**: `npm start` (uses $PORT from Railway)

**Persistent Volume**: /app/data mounted to persist sandbox.db across restarts.

**On First Deploy or After Reset**:
- Check if database exists
- If not, run Prisma migration and seed script
- Start server

**Shared Sandbox**: All visitors share one instance; one shift at a time (enforced by timeShiftActive flag).

---

## Future: Nymbus Core Integration

**Current**:
- Database: Prisma + SQLite (local/demo)
- Jobs: Standalone TypeScript modules
- API: Next.js routes

**When Integrating with Nymbus**:
1. Swap Prisma datasource to PostgreSQL (schema aligns with core tables)
2. Replace job modules with Nymbus job definitions (keep interface contract)
3. Replace API routes with Nymbus service clients
4. Replace React UI with Nymbus standard components

**TimeShift Engine and BankingCalendar** remain unchanged (domain logic is portable).

---

## Future: AI Prompt Control and MCP

**AI Prompts**: Accept natural language commands
- "Create 10 savings accounts with $1K–$10K balances"
- "Shift 6 months, depositing $500 on the 1st of each month"

**MCP Tools**: External systems call sandbox via MCP
- `timeshift_create_account(type, balance, rate)`
- `timeshift_execute_shift(targetDate)`
- `timeshift_get_results()`

**Use Cases**:
- Conversational testing with LLM
- Automated QA pipelines in CI/CD
- Nymbus core uses MCP to validate features pre-release

---

## Decision Log

| Decision | Chosen | Rejected | Reason |
|----------|--------|----------|--------|
| Framework | Next.js 15 App Router | Separate frontend/backend | Simpler local dev, single Railway instance, clean API boundaries |
| Database | SQLite | PostgreSQL | Zero-config dev, Railway compatible, sufficient for MVP |
| Processing | Day-by-day transaction | Batch process all days | Accurate progress reporting, clean rollback, easier debugging |
| Money | BigInt micro-dollars | Integer cents | 90+ day precision without fractional cent loss |
| Rates | Basis points (Int) | Floating-point % | Exact representation, no drift |
| Session Image | JSON snapshot | Database-level backup | Simpler implementation, works for 6 seeded accounts |
| Posting Rounding | Half up: (accrued+5000)/10000 | Banker's rounding | Standard practice, simpler to explain |
| Calendar | Hardcoded holidays 2024–2030 | Federal Reserve API | MVP scope; can fetch later |
| CD Maturity | Posts any day (even weekend) | Only banking days | Matches requirements, test visibility |
| Interest Accrual | Every calendar day | Only banking days | Accurate compounding, matches banking practice |

---

## Planned

| Component | Status | Notes |
|-----------|--------|-------|
| Session Management | ✓ | Start, continue, end, reset |
| Time Shift Engine | ✓ | Day iterator, transaction wrapper, failure rollback |
| Scheduled Jobs | ✓ | Accrual, referral, posting, fees, CD maturity |
| Banking Calendar | ✓ | Hardcoded holidays 2024–2030 |
| Account Management | ✓ | View, create, deposit, withdraw |
| Results Checker | ✓ | Independent validation, modified flag |
| API | ✓ | Sessions, time shift, accounts, results, reset |
| UI | ✓ | Account list, session controls, test results |
| Error Handling | ✓ | Per-day rollback, failure logging |
| Testing | ✓ | Unit and integration tests |
| Railway Deployment | ✓ | SQLite persistent volume, seed on first run |
