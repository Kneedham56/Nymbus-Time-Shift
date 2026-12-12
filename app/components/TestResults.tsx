"use client";

import type { TestCaseResult } from "./types";
import { errorText, num, okText, table, td, th } from "./styles";

const STATUS_COLOR: Record<string, string> = { PASS: okText.color as string, FAIL: errorText.color as string, NOT_RUN: "#666" };
const STATUS_LABEL: Record<string, string> = { PASS: "PASS", FAIL: "FAIL", NOT_RUN: "Not run" };

export function TestResults({ cases, error }: { cases: TestCaseResult[] | null; error: string | null }) {
  if (error) return <p style={errorText}>Error: {error}</p>;
  if (cases === null) return <p>Loading test results…</p>;

  return (
    <div>
      {cases.every((c) => c.status === "NOT_RUN") && (
        <p style={{ fontWeight: "bold" }}>Not run yet. Start a session and shift time forward to check results.</p>
      )}
      {cases.map((c) => (
        <div key={c.name} style={{ marginBottom: 12 }}>
          <h3 style={{ marginBottom: 4 }}>
            {c.name} <span style={{ color: STATUS_COLOR[c.status] }}>{STATUS_LABEL[c.status]}</span>
          </h3>
          <table style={table}>
            <thead>
              <tr>
                <th style={th}>Account</th>
                <th style={{ ...th, textAlign: "right" }}>Expected posted / accrued</th>
                <th style={{ ...th, textAlign: "right" }}>Actual posted / accrued</th>
                <th style={th}>Result</th>
                <th style={th}>Reason</th>
              </tr>
            </thead>
            <tbody>
              {c.accounts.map((a) => (
                <tr key={a.accountNumber}>
                  <td style={td}>{a.accountNumber}</td>
                  <td style={num}>{a.expected ? `${a.expected.posted} / ${a.expected.accrued}` : "—"}</td>
                  <td style={num}>{a.actual ? `${a.actual.posted} / ${a.actual.accrued}` : "—"}</td>
                  <td style={{ ...td, color: a.result === "Pass" ? okText.color : a.result === "Fail" ? errorText.color : "#666" }}>
                    {a.result}
                  </td>
                  <td style={td}>{a.reason ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
