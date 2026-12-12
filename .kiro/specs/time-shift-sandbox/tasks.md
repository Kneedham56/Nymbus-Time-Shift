# Tasks: TimeShift Sandbox

## Rules
- **Never change an expected value to make a test pass.**
- **Do one task at a time, then stop for my review.**
- **Only mark a task complete after its check has actually been run.**

---

## Task 1: Setup, Database, Seed

**Covers**: 1.1, 1.2, 10.3, 10.8, 11.1–11.3

**Files**: package.json, tsconfig.json, prisma/schema.prisma, lib/seed.ts

**Build**: Next.js 15 App Router + Prisma + SQLite at ./data/sandbox.db. Seed 6 test accounts (TEST-CD-001, TEST-SAVINGS-001, etc.) dated 2027-01-04.

**Done When**: npm install && npm run dev works; SELECT COUNT(*) FROM Account returns 6.

---

## Task 2: Dates, Calendar, Money

**Covers**: 2.7–2.9, 8.1–8.7

**Files**: lib/dates.ts, lib/money.ts, __tests__/dates.test.ts, __tests__/money.test.ts

**Build**: Date helpers (addDays, getDayOfWeek, isLastBankingDayOfMonth). Banking calendar (isBankingDay, isFederalHoliday, holidays 2024–2030). Money helpers: interest formula `(posted+accrued)*rateBps/3650000n`, posting formula `(accrued+5000n)/10000n*10000n`.

**Done When**: All unit tests pass; Jan 29 2027 is last banking day of January, Feb 26 is last of February.

---

## Task 3: Jobs, Time Shift, Results Checker

**Covers**: 2.1–2.6, 3.1–3.6, 4.1–4.9, 5.1–5.9, 6.1–6.12, 10.1–10.7

**Files**: lib/jobs/*.ts, lib/timeShiftEngine.ts, lib/resultsChecker.ts, __tests__/timeShift.integration.test.ts

**Build**: Jobs run in order: referral → accrual → maturity → posting → fees. Each day is one transaction; failure rolls back entire day. JobRun records prevent duplicates (SUCCESS blocks re-run). Results checker: separate code, never imports jobs, recalculates expected values.

**Done When**: 30-day shift: TEST-CD-001 posted=10,014.26/accrued=2.19 ✓; 45-day, 95-day shifts: all expected values match.

---

## Task 4: Sessions, Restore, Reset

**Covers**: 1.1, 1.5–1.7

**Files**: lib/sessions.ts, lib/reset.ts, app/api/sessions/*, app/api/reset-demo/route.ts

**Build**: Start: snapshot accounts/links/transactions/jobs/modified/date to JSON. Continue: new target date, no restore. End: restore all state including modified flag, delete session data. Reset: delete all, reload seed.

**Done When**: Start → deposit → end → state restored exactly (posted, accrued, modified=false, clock at 2027-01-04).

---

## Task 5: API & Results

**Covers**: 10.1–10.7

**Files**: app/api/*/route.ts, lib/resultsChecker.ts

**Build**: GET /api/sandbox/state, /api/accounts, /api/accounts/:accountNumber/transactions, /api/accounts/:accountNumber/{deposit,withdraw}. POST /api/time-shift (SSE stream), /api/sessions/*, /api/test-results.

**Done When**: Full session via API: start → shift → results → end. Results match expected table; modified accounts show "Not checked".

---

## Task 6: Main Screen & Session UI

**Covers**: 7.1, 7.2, 7.7

**Files**: app/page.tsx, app/components/SessionControls.tsx, app/components/AccountList.tsx, app/components/TestResults.tsx, app/components/Progress.tsx

**Build**: Header "2027-01-04 12:00 AM ET" + banner. Session controls. Account list (number, type, balance, status). Test results. Progress bar. Loading/error states.

**Done When**: User can start session, shift to 30 days, review results, end. All expected values visible.

---

## Task 7: Account Actions, Job Log, UI States

**Covers**: 7.3–7.9, 9.1–9.5

**Files**: app/components/AccountDetail.tsx, CreateAccount.tsx, JobLog.tsx, error/empty/loading states

**Build**: Detail view: all fields, transactions, deposit/withdraw (CD-disabled), create form. Job log. Empty/loading/error states.

**Done When**: Create account, deposit/withdraw work (modified=true), job log displays, all states render.

---

## Task 8: README, Railway, Requirements Checklist

**Covers**: 1–11

**Files**: README.md, railway.toml, requirements.md checklist

**Build**: README with npm install && npm run dev, tests, overview. Railway config. Requirements table with completion status and test results.

**Done When**: README complete, Railway deploy works (or local sim), requirements ✓ with real results.

---

## Summary

| Task | Goal | Check |
|------|------|-------|
| 1 | Setup | npm install && npm run dev, 6 accounts |
| 2 | Dates/money | Tests pass, calendar correct |
| 3 | Jobs/engine | Expected values match 30/45/95 days |
| 4 | Sessions | End session restores exactly |
| 5 | API | Full session through API works |
| 6 | Main UI | User can start/shift/review/end |
| 7 | Actions | Create/deposit/withdraw/log work |
| 8 | Docs | README, Railway, requirements ✓ |
