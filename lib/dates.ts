// Sandbox dates are "YYYY-MM-DD" strings. All arithmetic uses UTC so the
// server's time zone can never shift a date.

export const CALENDAR_FIRST_YEAR = 2024;
export const CALENDAR_LAST_YEAR = 2030;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns [year, month (1-12), day], or throws if the text is not a real date. */
export function parseDate(date: string): [number, number, number] {
  const match = DATE_PATTERN.exec(date);
  if (!match) {
    throw new RangeError(`Invalid date "${date}": expected YYYY-MM-DD`);
  }
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
    throw new RangeError(`Invalid date "${date}": no such calendar day`);
  }
  return [y, m, d];
}

export function isValidDate(date: string): boolean {
  try {
    parseDate(date);
    return true;
  } catch {
    return false;
  }
}

function toUtc(date: string): Date {
  const [y, m, d] = parseDate(date);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(utc: Date): string {
  const y = String(utc.getUTCFullYear()).padStart(4, "0");
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new RangeError(`addDays expects a whole number of days, got ${days}`);
  }
  const utc = toUtc(date);
  utc.setUTCDate(utc.getUTCDate() + days);
  return fromUtc(utc);
}

/** 0 = Sunday ... 6 = Saturday */
export function getDayOfWeek(date: string): number {
  return toUtc(date).getUTCDay();
}

export function isWeekend(date: string): boolean {
  const dow = getDayOfWeek(date);
  return dow === 0 || dow === 6;
}

export function isInCalendarRange(date: string): boolean {
  const [y] = parseDate(date);
  return y >= CALENDAR_FIRST_YEAR && y <= CALENDAR_LAST_YEAR;
}

function assertInCalendarRange(date: string): void {
  if (!isInCalendarRange(date)) {
    throw new RangeError(
      `Date ${date} is beyond the available holiday calendar (${CALENDAR_FIRST_YEAR}-${CALENDAR_LAST_YEAR})`
    );
  }
}

/**
 * US federal holidays as observed, per requirement 8.3, 2024-2030.
 * A holiday on Saturday stays on Saturday (8.5). A holiday on Sunday
 * moves to Monday (8.6).
 */
export const FEDERAL_HOLIDAYS: ReadonlySet<string> = new Set([
  // 2024
  "2024-01-01", "2024-01-15", "2024-02-19", "2024-05-27", "2024-06-19", "2024-07-04",
  "2024-09-02", "2024-10-14", "2024-11-11", "2024-11-28", "2024-12-25",
  // 2025
  "2025-01-01", "2025-01-20", "2025-02-17", "2025-05-26", "2025-06-19", "2025-07-04",
  "2025-09-01", "2025-10-13", "2025-11-11", "2025-11-27", "2025-12-25",
  // 2026 (July 4 is a Saturday)
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-05-25", "2026-06-19", "2026-07-04",
  "2026-09-07", "2026-10-12", "2026-11-11", "2026-11-26", "2026-12-25",
  // 2027 (June 19 and Dec 25 are Saturdays; July 4 is a Sunday, observed July 5)
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-05-31", "2027-06-19", "2027-07-05",
  "2027-09-06", "2027-10-11", "2027-11-11", "2027-11-25", "2027-12-25",
  // 2028 (Jan 1 and Nov 11 are Saturdays)
  "2028-01-01", "2028-01-17", "2028-02-21", "2028-05-29", "2028-06-19", "2028-07-04",
  "2028-09-04", "2028-10-09", "2028-11-11", "2028-11-23", "2028-12-25",
  // 2029 (Nov 11 is a Sunday, observed Nov 12)
  "2029-01-01", "2029-01-15", "2029-02-19", "2029-05-28", "2029-06-19", "2029-07-04",
  "2029-09-03", "2029-10-08", "2029-11-12", "2029-11-22", "2029-12-25",
  // 2030
  "2030-01-01", "2030-01-21", "2030-02-18", "2030-05-27", "2030-06-19", "2030-07-04",
  "2030-09-02", "2030-10-14", "2030-11-11", "2030-11-28", "2030-12-25",
]);

export function isFederalHoliday(date: string): boolean {
  assertInCalendarRange(date);
  return FEDERAL_HOLIDAYS.has(date);
}

/** A weekday that is not a federal holiday (8.1). */
export function isBankingDay(date: string): boolean {
  assertInCalendarRange(date);
  return !isWeekend(date) && !FEDERAL_HOLIDAYS.has(date);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function lastBankingDayOfMonth(year: number, month: number): string {
  const mm = String(month).padStart(2, "0");
  for (let day = daysInMonth(year, month); day >= 1; day--) {
    const date = `${year}-${mm}-${String(day).padStart(2, "0")}`;
    if (isBankingDay(date)) return date;
  }
  throw new Error(`No banking day in ${year}-${mm}`);
}

export function isLastBankingDayOfMonth(date: string): boolean {
  const [y, m] = parseDate(date);
  return lastBankingDayOfMonth(y, m) === date;
}
