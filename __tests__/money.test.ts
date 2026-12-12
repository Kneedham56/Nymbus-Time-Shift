import {
  dailyInterest,
  formatDollars,
  formatRatePercent,
  parseDollars,
  parseRatePercent,
  roundAccruedForPosting,
} from "../lib/money";

describe("formatting", () => {
  it("formats micro-dollars as dollars, half up to the cent", () => {
    expect(formatDollars(10_014_260_000n)).toBe("10,014.26");
    expect(formatDollars(2_191_410n)).toBe("2.19");
    expect(formatDollars(4_999n)).toBe("0.00");
    expect(formatDollars(5_000n)).toBe("0.01");
    expect(formatDollars(-5_000n)).toBe("-0.01");
    expect(formatDollars(-4_999n)).toBe("0.00");
    expect(formatDollars(1_000_000_000_000n)).toBe("1,000,000.00");
  });

  it("converts rates between percent text and basis points", () => {
    expect(formatRatePercent(410)).toBe("4.10");
    expect(formatRatePercent(50)).toBe("0.50");
    expect(parseRatePercent("4.1")).toBe(410);
    expect(parseRatePercent("2")).toBe(200);
    expect(() => parseRatePercent("1.234")).toThrow();
    expect(() => parseRatePercent("abc")).toThrow();
    expect(() => parseRatePercent("101")).toThrow();
  });
});

describe("dailyInterest", () => {
  it("one day on $10,000 at 200 bps is 547945 micro-dollars", () => {
    expect(dailyInterest(10_000_000_000n, 0n, 200)).toBe(547_945n);
  });

  it("earns nothing when posted + accrued is zero or negative", () => {
    expect(dailyInterest(0n, 0n, 200)).toBe(0n);
    expect(dailyInterest(-10_000_000n, 0n, 200)).toBe(0n);
  });
});

describe("roundAccruedForPosting", () => {
  it("4999 rounds to 0 cents", () => {
    expect(roundAccruedForPosting(4_999n)).toEqual({ postedMicro: 0n, leftoverMicro: 4_999n });
  });

  it("5000 rounds to 1 cent", () => {
    expect(roundAccruedForPosting(5_000n)).toEqual({ postedMicro: 10_000n, leftoverMicro: -5_000n });
  });
});

describe("parseDollars", () => {
  it.each(["abc", "1.234", ""])("rejects %p", (text) => {
    expect(() => parseDollars(text)).toThrow(/Invalid amount/);
  });

  it("accepts valid dollar text", () => {
    expect(parseDollars("10000")).toBe(10_000_000_000n);
    expect(parseDollars("10.5")).toBe(10_500_000n);
    expect(parseDollars("0.01")).toBe(10_000n);
  });
});
