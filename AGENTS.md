# Guide for AI coding agents

Start with [README.md](README.md) → Quick Start. The spec is in `.kiro/specs/time-shift-sandbox/` (requirements.md, design.md, tasks.md).

## Run and verify

```bash
npm install                # runs prisma generate
npm test                   # expect 6 suites, 68 tests passing
npm run build              # expect "Compiled successfully"
npm run dev                # http://localhost:3000, header "Monday, January 4, 2027 12:00 AM ET"
```

On Windows PowerShell use `npm.cmd` / `npx.cmd`. Do not change the execution policy.

The dev server is long-running. Start it in the background, check the page, and stop it when done. On Windows, stop it before `npm install`, `npm run reset`, or `npm run build`: it locks Prisma and database files.

## Rules

- Never change a value in design.md "Expected Values", or an expected value in a test, to make a test pass. Fix the code.
- Do not report something as working without running it.
- Never hide errors (no swallowed exceptions, no output sent to null).
- `lib/resultsChecker.ts` must not import `lib/jobs.ts`, `lib/timeShiftEngine.ts`, or `lib/money.ts`. It is the independent check.
- Money is BigInt micro-dollars. Never use Number for money math.
- Dates are "YYYY-MM-DD" strings; do date math in UTC only.
- Tests use their own databases (`data/test-*.db`); never point tests at `data/sandbox.db`.
- Do not push to the remote unless asked.

## Where things are

| Change | File |
|--------|------|
| Interest, rounding, fee constants | `lib/money.ts` |
| Holidays, banking days | `lib/dates.ts` |
| Scheduled jobs and their order | `lib/jobs.ts` |
| Day loop, rollback, error log | `lib/timeShiftEngine.ts` |
| Expected values (independent) | `lib/resultsChecker.ts` |
| Seed accounts | `prisma/seed.ts` |
| Schema | `prisma/schema.prisma` (then regenerate `prisma/migrations/0_init/migration.sql` with `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`) |
| UI | `app/components/Sandbox.tsx` and siblings |
