"use client";

import type { JobRunView } from "./types";
import { errorText, table, td, th } from "./styles";

export function JobLog({ runs, error }: { runs: JobRunView[] | null; error: string | null }) {
  if (error) return <p style={errorText}>Error: {error}</p>;
  if (runs === null) return <p>Loading job log…</p>;
  if (runs.length === 0) return <p>No jobs have run yet.</p>;

  return (
    <table style={table}>
      <thead>
        <tr>
          <th style={th}>Sandbox date</th>
          <th style={th}>Job</th>
          <th style={th}>Status</th>
          <th style={th}>Executed at (server time)</th>
          <th style={th}>Error</th>
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => (
          <tr key={`${r.jobName}-${r.sandboxDate}`}>
            <td style={td}>{r.sandboxDate}</td>
            <td style={td}>{r.jobName}</td>
            <td style={{ ...td, color: r.status === "SUCCESS" ? undefined : errorText.color }}>{r.status}</td>
            <td style={td}>{new Date(r.executedAt).toLocaleString()}</td>
            <td style={td}>{r.errorMessage ?? ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
