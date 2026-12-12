"use client";

import type { TestCaseResult } from "./types";

const CASE_PILL: Record<string, [string, string]> = {
  PASS: ["pill-green", "PASS"],
  FAIL: ["pill-red", "FAIL"],
  NOT_RUN: ["pill-gray", "Not run"],
};
const ROW_PILL: Record<string, string> = { Pass: "pill-green", Fail: "pill-red", "Not run": "pill-gray" };

const CASE_HELP: Record<string, string> = {
  "3-Month CD Interest Posting": "$10,000 CD at 2.00%: interest accrues daily, posts each month end, and pays out at maturity on Apr 4, 2027.",
  "Savings Maintenance Fee": "$10 monthly fee below a $5,000 posted balance, unless the fee waiver is on.",
  "HYSA Referral Bonus": "+0.10% rate for a HYSA with 3 or more linked accounts; none with fewer.",
};

export function TestResults({ cases, error }: { cases: TestCaseResult[] | null; error: string | null }) {
  if (error) return <p className="error-text">Error: {error}</p>;
  if (cases === null) return <p className="muted">Loading test results…</p>;

  return (
    <div>
      {cases.every((c) => c.status === "NOT_RUN") && (
        <div className="notice">Not run yet. Start a session and move the clock forward to check results.</div>
      )}
      {cases.map((c) => {
        const [pill, label] = CASE_PILL[c.status];
        return (
          <div key={c.name} className="case">
            <div className="case-head">
              <div>
                <h3>{c.name}</h3>
                <p>{CASE_HELP[c.name]}</p>
              </div>
              <span className={`pill ${pill}`}>{label}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Account</th>
                  <th className="num">Expected posted / accrued</th>
                  <th className="num">Actual posted / accrued</th>
                  <th>Result</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {c.accounts.map((a) => (
                  <tr key={a.accountNumber}>
                    <td className="mono">{a.accountNumber}</td>
                    <td className="num">{a.expected ? `$${a.expected.posted} / $${a.expected.accrued}` : "—"}</td>
                    <td className="num">{a.actual ? `$${a.actual.posted} / $${a.actual.accrued}` : "—"}</td>
                    <td>
                      <span className={`pill ${ROW_PILL[a.result]}`}>{a.result}</span>
                    </td>
                    <td className="muted">{a.result === "Not run" ? "" : a.reason ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
