import {
  addDays,
  getDayOfWeek,
  isBankingDay,
  isFederalHoliday,
  isLastBankingDayOfMonth,
  isValidDate,
  lastBankingDayOfMonth,
  FEDERAL_HOLIDAYS,
} from "../lib/dates";

describe("federal holidays", () => {
  it.each(["2027-01-18", "2027-02-15"])("%s is a holiday", (d) => {
    expect(isFederalHoliday(d)).toBe(true);
    expect(isBankingDay(d)).toBe(false);
  });

  it("2027-07-05 is a holiday because July 4 is a Sunday", () => {
    expect(getDayOfWeek("2027-07-04")).toBe(0);
    expect(isFederalHoliday("2027-07-05")).toBe(true);
    expect(isBankingDay("2027-07-05")).toBe(false);
  });

  it.each([
    ["2027-06-18", "2027-06-19"],
    ["2027-12-24", "2027-12-25"],
  ])("%s is a banking day because %s falls on Saturday", (friday, holiday) => {
    expect(getDayOfWeek(holiday)).toBe(6);
    expect(isBankingDay(friday)).toBe(true);
  });

  it("rejects dates outside the 2024-2030 calendar", () => {
    expect(() => isBankingDay("2031-01-02")).toThrow(/beyond the available holiday calendar/);
    expect(() => isBankingDay("2023-12-29")).toThrow(/beyond the available holiday calendar/);
  });

  // Rebuilds the list from the rules in requirement 8.3, 8.5 and 8.6
  // to catch typos in the hardcoded table.
  it("matches the Federal Reserve rules for every year 2024-2030", () => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
    const dow = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const nthWeekday = (y: number, m: number, weekday: number, n: number) => {
      const first = (weekday - dow(y, m, 1) + 7) % 7 + 1;
      return iso(y, m, first + 7 * (n - 1));
    };
    const lastMonday = (y: number, m: number) => {
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return iso(y, m, last - ((dow(y, m, last) - 1 + 7) % 7));
    };
    const fixed = (y: number, m: number, d: number) =>
      dow(y, m, d) === 0 ? iso(y, m, d + 1) : iso(y, m, d);

    const expected = new Set<string>();
    for (let y = 2024; y <= 2030; y++) {
      [
        fixed(y, 1, 1),
        nthWeekday(y, 1, 1, 3),
        nthWeekday(y, 2, 1, 3),
        lastMonday(y, 5),
        fixed(y, 6, 19),
        fixed(y, 7, 4),
        nthWeekday(y, 9, 1, 1),
        nthWeekday(y, 10, 1, 2),
        fixed(y, 11, 11),
        nthWeekday(y, 11, 4, 4),
        fixed(y, 12, 25),
      ].forEach((d) => expected.add(d));
    }
    expect([...FEDERAL_HOLIDAYS].sort()).toEqual([...expected].sort());
  });
});

describe("last banking day of month", () => {
  it.each(["2027-01-29", "2027-02-26", "2027-03-31", "2027-12-31"])("%s", (d) => {
    expect(isLastBankingDayOfMonth(d)).toBe(true);
  });

  it("2027-05-28, because May 31 is Memorial Day", () => {
    expect(isFederalHoliday("2027-05-31")).toBe(true);
    expect(lastBankingDayOfMonth(2027, 5)).toBe("2027-05-28");
    expect(isLastBankingDayOfMonth("2027-05-31")).toBe(false);
  });

  it("2028-02-29 exists and is the last banking day of February 2028", () => {
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isLastBankingDayOfMonth("2028-02-29")).toBe(true);
  });
});

describe("addDays", () => {
  it("2027-02-28 plus 1 day is 2027-03-01", () => {
    expect(isValidDate("2027-02-29")).toBe(false);
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });

  it.each([
    [30, "2027-02-03"],
    [45, "2027-02-18"],
    [95, "2027-04-09"],
  ])("2027-01-04 plus %i days is %s", (days, expected) => {
    expect(addDays("2027-01-04", days)).toBe(expected);
  });

  it("2027-01-04 is a Monday", () => {
    expect(getDayOfWeek("2027-01-04")).toBe(1);
  });
});
