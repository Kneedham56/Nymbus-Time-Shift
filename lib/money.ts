// Money is BigInt micro-dollars: $1.00 = 1_000_000n, $0.01 = 10_000n.
// Never convert to Number for calculations.

export const MICRO_PER_DOLLAR = 1_000_000n;
export const MICRO_PER_CENT = 10_000n;

export const FEE_THRESHOLD_MICRO = 5_000n * MICRO_PER_DOLLAR; // $5,000
export const MONTHLY_FEE_MICRO = 10n * MICRO_PER_DOLLAR; // $10
export const REFERRAL_BONUS_BPS = 10; // +0.10%

/** 365 days * 10,000 basis points per 100% */
const BPS_DAYS_DIVISOR = 3_650_000n;

/**
 * One day of interest: (posted + accrued) * rateBps / 3,650,000.
 * Truncates toward zero; no rounding during accrual.
 * Returns 0 when posted + accrued is zero or negative.
 */
export function dailyInterest(postedMicro: bigint, accruedMicro: bigint, rateBps: number): bigint {
  if (!Number.isInteger(rateBps) || rateBps < 0) {
    throw new RangeError(`Rate must be a non-negative whole number of basis points, got ${rateBps}`);
  }
  const principal = postedMicro + accruedMicro;
  if (principal <= 0n) return 0n;
  return (principal * BigInt(rateBps)) / BPS_DAYS_DIVISOR;
}

/**
 * Rounds accrued interest half up to whole cents for posting.
 * Returns the amount to post and the leftover to carry forward.
 */
export function roundAccruedForPosting(accruedMicro: bigint): {
  postedMicro: bigint;
  leftoverMicro: bigint;
} {
  if (accruedMicro < 0n) {
    throw new RangeError(`Accrued interest cannot be negative, got ${accruedMicro}`);
  }
  const cents = (accruedMicro + MICRO_PER_CENT / 2n) / MICRO_PER_CENT;
  const postedMicro = cents * MICRO_PER_CENT;
  return { postedMicro, leftoverMicro: accruedMicro - postedMicro };
}

/** Dollars with commas, rounded half up to the cent: 10014260000n -> "10,014.26". */
export function formatDollars(micro: bigint): string {
  const negative = micro < 0n;
  const cents = ((negative ? -micro : micro) + MICRO_PER_CENT / 2n) / MICRO_PER_CENT;
  const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = `${whole}.${(cents % 100n).toString().padStart(2, "0")}`;
  return negative && cents > 0n ? `-${text}` : text;
}

/** Basis points as a percent string: 410 -> "4.10". */
export function formatRatePercent(bps: number): string {
  return `${Math.floor(bps / 100)}.${String(bps % 100).padStart(2, "0")}`;
}

/** Percent text with up to 2 decimals to basis points: "4.1" -> 410. */
export function parseRatePercent(text: string): number {
  const match = DOLLARS_PATTERN.exec(text);
  if (!match) {
    throw new RangeError(`Invalid rate "${text}": use a percent with up to 2 decimals, e.g. 2.00`);
  }
  const bps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (bps > 10_000) throw new RangeError(`Invalid rate "${text}": must be 100% or less`);
  return bps;
}

const DOLLARS_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parses dollar text such as "10", "10.5" or "10.25" into micro-dollars.
 * Rejects empty text, non-numbers, negatives, and more than 2 decimals.
 */
export function parseDollars(text: string): bigint {
  const match = DOLLARS_PATTERN.exec(text);
  if (!match) {
    throw new RangeError(`Invalid amount "${text}": use dollars with up to 2 decimals, e.g. 1234.56`);
  }
  const dollars = BigInt(match[1]);
  const cents = BigInt((match[2] ?? "").padEnd(2, "0"));
  return dollars * MICRO_PER_DOLLAR + cents * MICRO_PER_CENT;
}
