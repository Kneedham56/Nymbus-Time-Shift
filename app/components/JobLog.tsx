"use client";

import type { JobRunView } from "./types";

export function JobLog({ runs, error }: { runs: JobRunView[] | null; error: string | null }) {
  if (error) return <p className="error-text">Error: {error}</p>;
  if (runs === null) return <p className="muted">Loading job log…</p>;
  if (runs.length === 0) return <p className="muted">No jobs have run yet. Jobs run for each day the clock moves forward.</p>;

  return (
    <table>
      <thead>
        <tr>
          <th>Sandbox date</th>
          <th>Job</th>
          <th>Status</th>
          <th>Executed at (server time)</th>
          <th>Error</th>
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => (
          <tr key={`${r.jobName}-${r.sandboxDate}`}>
            <td>{r.sandboxDate}</td>
            <td className="mono">{r.jobName}</td>
            <td>
              <span className={`pill ${r.status === "SUCCESS" ? "pill-green" : "pill-red"}`}>{r.status === "SUCCESS" ? "Success" : "Failure"}</span>
            </td>
            <td className="muted">{new Date(r.executedAt).toLocaleString()}</td>
            <td className="error-text">{r.errorMessage ?? ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
