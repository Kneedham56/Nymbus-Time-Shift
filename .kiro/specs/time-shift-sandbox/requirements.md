# Requirements Document

## Introduction

### Purpose
This document defines the requirements for the **TimeShift Sandbox**, a time-travel testing environment for the Nymbus banking core. The system allows bank staff to accelerate time in a sandbox environment and validate that scheduled banking operations (interest posting, fee assessment, referral bonuses) execute correctly without waiting weeks or months in real time.

### Problem Statement
Testing new features before release is painful for banks because much of what a core banking system does happens on a schedule. Manual testing requires waiting for scheduled jobs to run in real time—making it impractical to validate behaviors that span months (e.g., CD maturity, recurring fees, interest compounding).

The TimeShift Sandbox solves this by allowing users to:
1. Seed test accounts into an isolated sandbox environment
2. Accelerate time forward by days, weeks, or months
3. Observe that all scheduled jobs (interest posting, fee assessment, referral bonuses) execute correctly for each simulated day
4. Validate expected outcomes against actual account states

### Users
- **Primary**: QA Engineers and Product Managers at Nymbus who need to validate scheduled banking operations before production release
- **Secondary**: Bank clients who want to test custom configurations or integrations in a safe environment

### Success Criteria
The system is successful if:
1. A QA engineer can validate a 3-month CD interest posting cycle in under 5 minutes
2. All scheduled jobs run correctly for every simulated day during a time shift
3. The sandbox remains isolated—no production or shared environment data is ever accessed
4. Test results clearly indicate pass/fail for expected banking behaviors

### Scope

#### In Scope (MVP)
- Time acceleration forward (days, weeks, months)
- Scheduled job execution for:
  - Interest posting (daily compounding, monthly crediting)
  - Monthly maintenance fee assessment with balance thresholds and overrides
  - Referral bonus interest rate adjustments
- Basic account management UI:
  - View account balances and transaction history
  - Manual deposits and withdrawals
  - Create new test accounts
- Session management (start new session, continue existing session)
- Banking calendar support (weekends, federal holidays, short months)
- Validation of three core test cases:
  1. 3-month CD posts interest at the correct rate
  2. Savings account fee assessment with minimum balance and waiver override
  3. HYSA referral bonus applies when 3 accounts are linked

#### Out of Scope (Future Phases)
- AI-driven test automation:
  - Natural language prompts to generate realistic test data
  - Scripted session execution (e.g., "deposit $1,000 monthly for 12 months")
  - Automated test reports across multiple session runs
- Additional banking features:
  - Loan repayment schedules
  - Mortgage amortization
  - Forecasting and projections
- Multi-user concurrent sessions with dashboard
- Session persistence and rollback
- Custom bank holiday calendars
- Integration with live Nymbus core APIs

#### Assumptions
These assumptions are made to enable prototype development and may change when integrated with the real Nymbus core:

1. **Scheduled Job Architecture**: The banking core operates by running scheduled jobs (interest posting, fee assessment) at specific times. These jobs must run sequentially for each day during a time shift.
2. **Data Seeding**: Test data can be seeded via API scripts, JSON import, or a minimal UI. The real Nymbus workflow may replace this with standard tooling.
3. **Environment Isolation**: This is a standalone sandbox environment. No production data ever touches this system.
4. **Partial Core Implementation**: Only the scheduled jobs needed for the three test cases will be implemented. This is not a full banking core reimplementation.
5. **Interest Calculation**: Daily compounding is used as the industry standard. Real implementations may use different methods based on bank or regulatory requirements.
6. **Banking Calendar**: US federal holidays are hardcoded for the MVP. Real implementations will connect to an official, updatable source of truth.
7. **API Contracts**: The system uses generic REST-style interfaces that can be adapted to Nymbus-specific API patterns when integrated.

---

## Glossary

- **Banking Core**: The backend system that manages accounts, transactions, and scheduled operations (interest posting, fees, etc.)
- **CD (Certificate of Deposit)**: A time-deposit account that pays a fixed interest rate for a specified term (e.g., 3 months)
- **HYSA (High-Yield Savings Account)**: A savings account offering higher interest rates, potentially with additional incentives like referral bonuses
- **Fee Waiver Override**: A boolean flag on an account that exempts it from maintenance fees regardless of balance
- **Referral Bonus**: An interest rate increase (e.g., +0.10 percentage points) granted when a specified number of accounts are linked
- **Scheduled Job**: An automated task that runs at a specific time (e.g., daily interest calculation, monthly fee assessment)
- **Session**: A time-shift operation that starts from a database snapshot and progresses the sandbox clock forward
- **Time Shift**: The act of accelerating the sandbox clock forward by a specified number of days, triggering all scheduled jobs for each simulated day
- **Sandbox**: An isolated testing environment that does not interact with production or other lower environments
- **Banking Day**: A weekday (Monday–Friday) that is not a US federal holiday
- **Annual Interest Rate**: The yearly percentage rate used to calculate interest on deposits
- **Posted Balance**: The account balance after the last monthly interest posting or fee assessment
- **Accrued Interest**: Interest earned since the last monthly posting but not yet added to the balance
- **Daily Compounding**: Interest is calculated daily based on the current posted balance plus accrued interest, then added to accrued interest
- **End-of-Day (EOD) Job**: A scheduled job that runs at the close of each banking day (e.g., interest posting, balance snapshots)
- **Maturity Date**: The date when a CD term ends and the principal plus interest becomes available

---

## Requirements

### Requirement 1: Session Management

**User Story:** As a QA engineer, I need to start a new time-shift session so that I can test scheduled banking operations in an isolated environment.

#### Acceptance Criteria

1.1 WHEN the user starts a new session, THE system SHALL save a snapshot (image) of the current database state and current date/time.

1.2 WHEN a new session is started, THE system SHALL display the current sandbox date and time in Eastern Time (ET).

1.3 WHEN the user selects a target date to shift to, THE system SHALL validate that the target date is in the future relative to the current sandbox date AND within the range of years covered by the hardcoded holiday calendar (2024–2030).

1.4 IF the target date is in the past, equal to the current sandbox date, or beyond the available holiday calendar, THEN THE system SHALL reject the request and display an error message stating the reason (e.g., "Target date must be in the future" or "Target date is beyond the available holiday calendar").

1.5 WHEN the user continues an existing session, THE system SHALL allow the user to select a new target date and shift forward from the current session date.

1.6 WHEN a session is active, THE system SHALL prevent starting a new session until the user explicitly ends or abandons the current session.

1.7 WHEN the user ends or abandons a session, THE system SHALL restore the saved snapshot from criterion 1.1, overwriting any changes made during the session.

#### Future State (Not Implemented in MVP)

- **Session Persistence**: Sessions will be saved with metadata (start date, end date, duration, test accounts) and displayed in a dashboard.
- **Session Rollback**: Users will be able to load a previous session state and continue from that checkpoint.
- **Concurrent Sessions**: Multiple users will be able to run independent sessions simultaneously without interference.

---

### Requirement 2: Time Shift Execution

**User Story:** As a QA engineer, I need the sandbox to shift time forward and execute all scheduled jobs so that I can validate banking operations without waiting in real time.

#### Acceptance Criteria

2.1 WHEN the user initiates a time shift to a target date, THE system SHALL advance the sandbox clock day-by-day from the current session date to the target date.

2.2 WHILE the time shift is in progress, THE system SHALL execute all scheduled jobs for each simulated day in sequential order.

2.3 WHEN a scheduled job is executed, THE system SHALL record the job name, execution date/time, and outcome (success or failure).

2.4 IF a scheduled job fails during a time shift, THEN THE system SHALL roll back all changes from that day, halt the time shift at the last completed day, display an error message describing the failure, and preserve the sandbox state at the point before the failed day started.

2.5 WHEN a time shift completes successfully, THE system SHALL display a summary showing the final sandbox date, number of days shifted, and total scheduled jobs executed.

2.6 WHILE the time shift is in progress, THE system SHALL display a progress indicator showing the current simulated date and percentage completion.

2.7 WHEN the sandbox clock advances, THE system SHALL process every calendar day sequentially. Interest accrues for every calendar day, including weekends and holidays. Scheduled job execution (posting and fee assessment) skips weekends and holidays and runs only on banking days.

2.8 WHEN February is encountered during a time shift, THE system SHALL correctly handle 28-day and 29-day (leap year) month lengths.

2.9 WHEN months with 30 or 31 days are encountered, THE system SHALL correctly handle the last day of the month for scheduled jobs.

#### Future State (Not Implemented in MVP)

- **Batch Execution**: An option to simulate all days instantly (non-sequentially) for faster testing, with risk analysis for job dependencies.
- **Partial Session Resume**: If a job fails, users can fix the data and resume the session from the failure point without restarting.

---

### Requirement 3: Scheduled Job Execution

**User Story:** As a QA engineer, I need scheduled jobs to run correctly for each simulated day so that I can validate interest posting, fee assessment, and referral bonuses.

#### Acceptance Criteria

3.1 THE system SHALL process every calendar day sequentially during a time shift—the clock never jumps over a day. For each calendar day, THE system SHALL execute these jobs:
   - Daily interest calculation (runs every calendar day)
   - Daily referral bonus eligibility check (runs every calendar day)
   - Monthly interest posting (runs only on the last banking day of the month)
   - Monthly maintenance fee assessment (runs only on the last banking day of the month, after interest posting)
   
   Exception: When a CD reaches maturity, its final interest posting runs immediately regardless of the day of week or holiday status.

3.2 WHEN a scheduled job is triggered, THE system SHALL process all eligible accounts in the sandbox.

3.3 WHEN a scheduled job completes, THE system SHALL update account balances and transaction history to reflect the job's actions.

3.4 IF a scheduled job encounters an error (e.g., missing account data, invalid balance), THEN THE system SHALL log the error with the account ID, job name, and error description.

3.5 WHEN the last banking day of the month is reached, THE system SHALL execute monthly jobs (interest crediting, fee assessment) before advancing to the next month.

3.6 WHEN a job modifies an account balance, THE system SHALL create a transaction record with the transaction type, amount, description, and timestamp.

---

### Requirement 4: Interest Posting for Certificates of Deposit (CD)

**User Story:** As a QA engineer, I need to validate that a 3-month CD posts interest correctly so that I can confirm scheduled interest calculations match expected outcomes.

#### Acceptance Criteria

4.1 WHEN a CD account is created, THE system SHALL store the principal amount, annual interest rate, maturity date, and opening date.

4.2 THE system SHALL track interest in two separate fields:
   - **Posted Balance**: The account balance after the last monthly interest posting
   - **Accrued Interest**: Interest earned since the last posting but not yet added to the balance

4.3 THE system SHALL calculate daily interest using the formula:
   - Daily Interest = ((Posted Balance + Accrued Interest) × Annual Interest Rate) / 365

4.4 WHEN the daily interest calculation job runs (every calendar day, including weekends and holidays), THE system SHALL add the daily interest to the Accrued Interest field.

4.5 WHEN the last banking day of the month is reached, THE system SHALL execute the interest posting job, which moves all Accrued Interest into the Posted Balance and creates a transaction record labeled "Interest Credit."

4.6 WHEN a CD account reaches its maturity date, THE system SHALL execute an interest posting job (regardless of the day of week or holiday status) to post any remaining Accrued Interest on the maturity date, then set the account status to "Matured" and stop accruing interest.

4.7 WHEN a CD account is opened, THE system SHALL accrue interest starting the opening day.

4.8 WHEN a CD account reaches its maturity day, THE system SHALL NOT accrue interest on the maturity day itself.

4.9 WHEN a CD account is past its maturity date, THE system SHALL display a status indicator showing "Matured" in the account UI and no longer accrue interest.

#### Future State (Not Implemented in MVP)

- **Auto-Renewal**: Mature CDs will automatically renew for another term at the current interest rate, or transfer the balance to a linked savings account per bank configuration.
- **Early Withdrawal Penalty**: Users can withdraw from a CD before maturity with a configurable penalty (e.g., forfeit 90 days of interest).

---

### Requirement 5: Maintenance Fee Assessment for Savings Accounts

**User Story:** As a QA engineer, I need to validate that savings accounts correctly assess or waive monthly maintenance fees based on balance thresholds and overrides.

#### Acceptance Criteria

5.1 WHEN a savings account is created, THE system SHALL store the minimum balance threshold ($5,000), the monthly maintenance fee amount ($10), and track interest in Posted Balance and Accrued Interest fields.

5.2 WHEN the last banking day of the month is reached, THE system SHALL execute the maintenance fee assessment job for all savings accounts.

5.3 WHEN the fee assessment job runs, THE system SHALL check the Posted Balance (not including Accrued Interest) at the end of the last banking day of the month.

5.4 IF the Posted Balance is less than $5,000 AND the fee waiver override is false, THEN THE system SHALL deduct the monthly maintenance fee ($10) from the Posted Balance and create a transaction record labeled "Monthly Maintenance Fee."

5.5 IF the Posted Balance is greater than or equal to $5,000, THEN THE system SHALL not deduct the monthly maintenance fee.

5.6 IF the fee waiver override is true, THEN THE system SHALL not deduct the monthly maintenance fee regardless of the Posted Balance.

5.7 WHEN a maintenance fee is assessed or waived, THE system SHALL create a transaction record with the amount (or "No fee assessed"), description, and timestamp.

5.8 WHEN an account has a fee waiver override, THE system SHALL display a "Fee Waiver Active" indicator in the account UI.

5.9 WHEN the last banking day of the month is reached, THE system SHALL also execute an interest posting job for all savings accounts, moving Accrued Interest into Posted Balance.

#### Future State (Not Implemented in MVP)

- **Average Daily Balance**: Fee assessment will be based on the average daily balance over the month, not the end-of-month balance.
- **Tiered Fee Structure**: Different fee amounts and balance thresholds based on account type or customer tier.

---

### Requirement 6: Referral Bonus for High-Yield Savings Accounts (HYSA)

**User Story:** As a QA engineer, I need to validate that a HYSA receives a referral bonus when 3 accounts are linked, so that I can confirm the interest rate adjustment is applied correctly.

#### Acceptance Criteria

6.1 WHEN a HYSA is created, THE system SHALL store the base annual interest rate and the referral bonus amount (+0.10 percentage points), and track interest in Posted Balance and Accrued Interest fields.

6.2 WHEN accounts are linked to a HYSA, THE system SHALL store the account IDs of the linked accounts as a referral relationship.

6.3 WHEN the daily referral bonus eligibility check runs (every calendar day), THE system SHALL count the number of active accounts linked to each HYSA.

6.4 IF a HYSA has 3 or more linked accounts, THEN THE system SHALL set the referral bonus eligibility flag to true.

6.5 IF a HYSA has fewer than 3 linked accounts, THEN THE system SHALL set the referral bonus eligibility flag to false.

6.6 WHEN calculating daily interest for a HYSA, IF the referral bonus eligibility flag is true, THE system SHALL use (Base Annual Interest Rate + 0.10%) as the rate; IF false, use only the Base Annual Interest Rate.

6.7 WHEN a HYSA has the referral bonus eligibility flag set to true, THE system SHALL calculate daily interest using the formula:
   - Daily Interest = ((Posted Balance + Accrued Interest) × (Base Annual Interest Rate + 0.10%)) / 365

6.8 WHEN a HYSA has the referral bonus eligibility flag set to false, THE system SHALL calculate daily interest using the formula:
   - Daily Interest = ((Posted Balance + Accrued Interest) × Base Annual Interest Rate) / 365

6.9 WHEN the daily interest calculation job runs, THE system SHALL add the daily interest to the Accrued Interest field.

6.10 WHEN the last banking day of the month is reached, THE system SHALL execute an interest posting job, moving all Accrued Interest into Posted Balance.

6.11 WHEN the referral bonus eligibility changes, THE system SHALL apply the new rate starting the next daily interest calculation.

6.12 WHEN a HYSA has an active referral bonus, THE system SHALL display a "Referral Bonus Active: +0.10% annual interest rate" indicator in the account UI.

#### Future State (Not Implemented in MVP)

- **Dynamic Linking**: Users can link accounts via the UI by clicking "Add Referral" on an account and entering the account number to link.
- **Retroactive Bonus**: If accounts are linked mid-month, the bonus applies retroactively to the start of the month for interest calculation purposes.
- **Tiered Bonuses**: Different bonus amounts based on the number of accounts linked (e.g., 3 accounts = +0.10%, 5 accounts = +0.20%).

---

### Requirement 7: Account Management UI

**User Story:** As a QA engineer, I need a basic UI to view account balances, transaction history, and create test accounts so that I can interact with the sandbox and validate test outcomes.

#### Acceptance Criteria

7.1 THE system SHALL display a list of all accounts in the sandbox showing:
   - Account number
   - Account type (CD, Savings, HYSA)
   - Current balance
   - Account status (Active, Matured)

7.2 WHEN the user selects an account, THE system SHALL display detailed account information including:
   - Opening date
   - Annual interest rate
   - Maturity date (for CDs)
   - Fee waiver override status (for Savings accounts)
   - Referral bonus eligibility (for HYSAs)
   - Linked account IDs (for HYSAs)

7.3 WHEN the user selects an account, THE system SHALL display a transaction history showing:
   - Transaction date and time
   - Transaction type (Deposit, Withdrawal, Interest Credit, Monthly Maintenance Fee)
   - Transaction amount
   - Resulting balance

7.4 WHEN the user clicks "Deposit" or "Withdraw" on an account, THE system SHALL block the action IF the account is a CD and not yet matured, displaying an error message stating "Deposits and withdrawals are not allowed on CDs until maturity."

7.5 WHEN the user clicks "Deposit" or "Withdraw" on a non-CD account, THE system SHALL prompt for an amount and immediately update the account balance and transaction history.

7.6 THE system SHALL allow deposits and withdrawals on non-CD accounts at any time during a session, and subsequent scheduled jobs SHALL reflect the updated balance.

7.7 THE system SHALL display the current sandbox date and time in Eastern Time (ET) prominently in the UI header.

7.8 WHEN the user clicks "Create Account," THE system SHALL display a form to create a new test account with the following fields:
   - Account type (CD, Savings, HYSA)
   - Initial balance
   - Annual interest rate
   - Maturity date (for CDs)
   - Fee waiver override (for Savings accounts)

7.9 WHEN the user submits the "Create Account" form, THE system SHALL validate that required fields are filled and create the account with a unique account number.

#### Future State (Not Implemented in MVP)

- **Rich UI**: The account management interface will be absorbed into the standard Nymbus banking UI on adoption, with enhanced visuals, filters, and sorting.
- **Link Accounts UI**: Users can link accounts via a "Link Account" button that prompts for an account number to establish a referral relationship.
- **Export Test Results**: Users can export account states and transaction histories as CSV or JSON for reporting.

---

### Requirement 8: Banking Calendar and Holidays

**User Story:** As a QA engineer, I need the sandbox to respect banking hours, weekends, and holidays so that scheduled jobs run on realistic banking days.

#### Acceptance Criteria

8.1 THE system SHALL define a banking day as any weekday (Monday–Friday) that is not a US federal holiday.

8.2 WHEN the sandbox clock advances, THE system SHALL process every calendar day sequentially—the clock never jumps over a day. Interest accrues and referral checks run for every calendar day. Scheduled job execution (posting and fee assessment) skips weekends and holidays.

8.3 THE system SHALL maintain a hardcoded list of US federal holidays following the Federal Reserve holiday schedule for the years 2024–2030, including:
   - New Year's Day (January 1)
   - Martin Luther King Jr. Day (third Monday in January)
   - Presidents' Day (third Monday in February)
   - Memorial Day (last Monday in May)
   - Juneteenth (June 19)
   - Independence Day (July 4)
   - Labor Day (first Monday in September)
   - Columbus Day (second Monday in October)
   - Veterans Day (November 11)
   - Thanksgiving (fourth Thursday in November)
   - Christmas (December 25)

8.4 WHEN the sandbox clock advances to a US federal holiday, THE system SHALL process the day for interest accrual and referral checks but skip posting and fee assessment jobs.

8.5 IF a holiday falls on a Saturday, THEN THE system SHALL observe the holiday on Saturday (not moved to Friday).

8.6 IF a holiday falls on a Sunday, THEN THE system SHALL observe the holiday on Monday (the following day).

8.7 WHEN the last banking day of the month is reached, THE system SHALL execute monthly jobs (interest posting first, then fee assessment) on that banking day.

#### Future State (Not Implemented in MVP)

- **Dynamic Holiday Calendar**: The system will connect to an official, updateable source of truth for banking holidays (e.g., Federal Reserve API).
- **Custom Bank Holidays**: Banks will be able to configure their own closed days (e.g., regional holidays, special closures).

---

### Requirement 9: Error Handling and Logging

**User Story:** As a QA engineer, I need clear error messages and logs so that I can diagnose and fix issues when scheduled jobs fail.

#### Acceptance Criteria

9.1 IF a scheduled job fails during a time shift, THEN THE system SHALL display an error message containing:
   - The job name
   - The simulated date when the failure occurred
   - The account ID (if applicable)
   - A description of the error

9.2 WHEN a job fails, THE system SHALL log the error to a persistent error log file with timestamp, job name, account ID, and error details.

9.3 WHEN a time shift completes successfully, THE system SHALL display a success message showing the final sandbox date and total jobs executed.

9.4 THE system SHALL provide a "View Logs" option that displays the last 100 scheduled job executions with status (success, failure) and execution time.

9.5 IF an account balance goes negative due to a fee deduction, THEN THE system SHALL allow the transaction and log a warning message stating "Account balance is negative."

#### Future State (Not Implemented in MVP)

- **Structured Logging**: Logs will be exported in JSON format for integration with monitoring and alerting systems.
- **Automated Alerts**: The system will send notifications (email, Slack) when critical errors occur during a time shift.

---

### Requirement 10: Test Validation and Results Reporting

**User Story:** As a QA engineer, I need to validate test outcomes against expected results so that I can confirm whether scheduled banking operations executed correctly.

#### Acceptance Criteria

10.1 THE system SHALL calculate and display expected results separately from the actual scheduled job logic, ensuring the validation can catch bugs in the job code.

10.2 WHEN a time shift completes, THE system SHALL display a test results summary for each of the three core test cases, showing:
   - **Test Case Name** (e.g., "3-Month CD Interest Posting")
   - **Expected Value** (calculated independently, not from job code)
   - **Actual Value** (result from scheduled jobs)
   - **Pass/Fail** indicator
   - **Reason** (explanation if values differ)

10.3 WHEN seeding test data, THE system SHALL create the following comparison accounts to validate both pass and fail paths:
   - **CD Account**: 3-month CD with $10,000 initial balance and an annual interest rate of 2.00%
   - **Savings Account (Fee Pass)**: Savings account with $5,500 initial balance and no fee waiver override (should not be charged monthly fee)
   - **Savings Account (Fee Fail)**: Savings account with $3,000 initial balance and no fee waiver override (should be charged monthly fee)
   - **Savings Account (Fee Waiver)**: Savings account with $1,000 initial balance and fee waiver override set to true (should not be charged monthly fee)
   - **HYSA (Bonus Active)**: HYSA with $5,000 initial balance and 3 linked accounts (should receive +0.10% bonus)
   - **HYSA (Bonus Inactive)**: HYSA with $5,000 initial balance and 2 linked accounts (should not receive bonus)

10.4 FOR the CD test case: THE system SHALL calculate expected interest using daily compounding with the same posting dates and rounding rules as the job code, in separate code from the jobs. The expected value must be calculated independently so the validation can catch bugs in the job logic.

10.5 FOR the Savings fee test cases: THE system SHALL verify that accounts below $5,000 are charged the $10 monthly fee (unless waived), accounts at or above $5,000 are not charged, and accounts with fee waiver override are exempt.

10.6 FOR the HYSA referral bonus test case: THE system SHALL verify that HYSAs with 3 or more linked accounts earn interest at (Base Rate + 0.10%), and HYSAs with fewer linked accounts earn interest at the base rate only.

10.7 THE system SHALL display the test results in the UI in a clear format showing pass/fail status, expected vs. actual values, and explanations for any mismatches. Deposits and withdrawals the user makes on a seeded account SHALL be included in that account's expected values, so the account is still checked (for example, the HYSA referral bonus still applies after a deposit). Before any day has been processed, THE system SHALL show results as "Not run" instead of a pass or fail.

10.8 THE system SHALL start all sessions with a fixed sandbox start date of Monday, January 4, 2027. All seeded test accounts are created on this date:
   - CD: Opened January 4, 2027; matures April 4, 2027
   - Savings accounts: Opened January 4, 2027 with annual interest rate of 0.50%
   - HYSA accounts: Opened January 4, 2027 with base annual interest rate of 4.00%

---

### Requirement 11: Data Isolation and Security

**User Story:** As a QA engineer, I need the sandbox to remain isolated from production and other environments so that test data never impacts real customer accounts.

#### Acceptance Criteria

11.1 THE system SHALL operate on a separate database instance that is not connected to any production or shared lower environment.

11.2 THE system SHALL not read from or write to any external data source except for the sandbox database.

11.3 WHEN test data is seeded, THE system SHALL validate that all account numbers are prefixed with "TEST-" to ensure they are distinguishable from real accounts.

11.4 THE system SHALL display a prominent banner in the UI stating "SANDBOX ENVIRONMENT – TEST DATA ONLY."

11.5 THE system SHALL not expose any API endpoints that allow access to production or external databases.

#### Future State (Not Implemented in MVP)

- **Audit Trails**: All session activity will be logged with user IDs and timestamps for compliance and audit purposes.
- **Role-Based Access Control**: Only authorized users (QA, Product Managers) will be able to start sessions or view test data.

---

## Summary

This requirements document defines the **TimeShift Sandbox MVP**, a time-travel testing environment for the Nymbus banking core. The system enables QA engineers to:

1. Accelerate time forward in an isolated sandbox
2. Validate scheduled banking operations (interest posting, fee assessment, referral bonuses)
3. Test three core use cases: CD interest, savings fees, and HYSA referral bonuses
4. View test results through a basic account management UI

**Next Steps**:
- Review and refine these requirements
- Create technical design specification
- Build task breakdown for implementation
- Implement MVP with Node.js, TypeScript, Prisma, and SQLite
