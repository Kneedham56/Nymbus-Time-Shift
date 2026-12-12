# Tasks: TimeShift Sandbox

## Rules
- **Never change an expected value to make a test pass.**
- **Test each task before starting the next.**
- **Only mark a task complete after its check has actually been run.**

---

## Task 1: Setup, Database, Seed

**Covers**: 1.1, 1.2, 10.3, 10.8, 11.1–11.3

**Files**: package.json, tsconfig.json, prisma/schema.prisma, prisma/migrations/0_init, prisma/seed.ts, scripts/setup.js, scripts/reset.js, app/page.tsx, __tests__/setup.test.ts

**Build**: Next.js 15 App Router + Prisma + SQLite at data/sandbox.db. Seed 6 TEST- accounts and 5 links, clock 2027-01-04, all in one transaction.

**Done When**: install, reset, test, and build pass; the page shows Monday, January 4, 2027.

---

## Task 2: Dates, Calendar, Money

**Covers**: 2.7–2.9, 8.1–8.7

**Files**: lib/dates.ts, lib/money.ts, __tests__/dates.test.ts, __tests__/money.test.ts

**Build**: addDays, getDayOfWeek, isBankingDay, isFederalHoliday, isLastBankingDayOfMonth, holidays 2024–2030. dailyInterest, roundAccruedForPosting, parseDollars.

**Done When**: unit tests pass; Jan 29 2027 and Feb 26 2027 are the last banking days of their months.

---

## Task 3: Jobs, Time Shift Engine, Results Checker

**Covers**: 2.1–2.7, 3.1–3.6, 4.1–4.9, 5.1–5.9, 6.1–6.11, 9.1, 9.2, 9.5, 10.1, 10.4–10.6

**Files**: lib/jobs.ts, lib/timeShiftEngine.ts, lib/resultsChecker.ts, __tests__/timeShift.test.ts

**Build**: Jobs in order referral → accrual → maturity → posting → fees. One transaction per day; failure rolls back the day and writes a FAILURE row and error log line. Results checker with its own math.

**Done When**: 30, 45, and 95-day shifts match the Expected Values table exactly; 30 + 15 = 45; forced failure rolls back; results checker passes all accounts at each milestone.

---

## Task 4: Sessions and Reset

**Covers**: 1.1, 1.5–1.7

**Files**: lib/sessions.ts, __tests__/sessions.test.ts

**Build**: Start (snapshot), end (exact restore), reset (reseed). Mutations require an active session.

**Done When**: start → deposit → shift → end restores posted, accrued, modified, transactions, job runs, and the clock exactly.

---

## Task 5: API Routes

**Covers**: 1.3, 1.4, 7.4–7.6, 7.9, 9.4, 10.2, 10.7

**Files**: lib/accounts.ts, app/api/**/route.ts, __tests__/api.test.ts

**Build**: Routes from the design API table, including the streamed time-shift response.

**Done When**: a full session through the route handlers works: results "Not run" at start → start → shift 30 days → test results all pass → deposit → shift again → still all pass → end.

---

## Task 6: Main Screen and Session UI

**Covers**: 1.2, 2.5, 2.6, 7.1, 7.7, 10.2, 10.7, 11.4

**Files**: app/page.tsx, app/components/*.tsx

**Build**: Header with date and banner, session controls, target date and quick shift buttons, progress, account list, test results.

**Done When**: in the browser, start → shift 30 days → results visible and passing → end.

---

## Task 7: Account Detail, Actions, Job Log

**Covers**: 4.9, 5.8, 6.12, 7.2–7.6, 7.8, 7.9, 9.3, 9.4

**Files**: app/components/*.tsx

**Build**: Account detail with transactions and indicators, deposit/withdraw (blocked on CDs), create account form, job log.

**Done When**: create account, deposit, withdraw work in the browser; CD actions show the error; job log shows runs.

---

## Task 8: README and Deployment Notes

**Covers**: 1–11

**Files**: README.md, AGENTS.md, package.json (`start` script), scripts/setup.js

**Build**: README with quick start for people and AI agents, scripts, tests, troubleshooting, prototype limits, Railway steps. No Railway config file (Railway has deprecated railway.toml; defaults are enough).

**Done When**: a fresh clone can follow the README to a running app, and `npm start` works with an absolute `DATABASE_URL` and `PORT` as on Railway.

---

## Summary

| Task | Goal | Status |
|------|------|--------|
| 1 | Setup | Complete: install, reset, 7 tests, build pass; page shows Monday, January 4, 2027 |
| 2 | Dates/money | Complete: 28 unit tests pass |
| 3 | Jobs/engine/checker | Complete: 19 tests pass, all 18 expected values match; independent replay of a 2027-07-22 shift matches every account |
| 4 | Sessions | Complete: 6 tests pass, exact restore verified |
| 5 | API | Complete: 8 route tests pass; HTTP smoke test against dev server passes |
| 6 | Main UI | Complete: browser walkthrough by user |
| 7 | Actions/log | Complete: deposits, shifts, CD maturity checked in browser by user; create account and job log covered by API tests |
| 8 | Docs | Complete: fresh clone passes npm ci, 68 tests, build, `npm start` with absolute DATABASE_URL and PORT, and `npm run dev` with no .env. Railway deploy not yet tested. |
