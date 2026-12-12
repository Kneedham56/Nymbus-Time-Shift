"use client";

import { useCallback, useEffect, useState } from "react";
import { addDays } from "@/lib/dates";
import { AccountDetail } from "./AccountDetail";
import { AccountList } from "./AccountList";
import { CreateAccount } from "./CreateAccount";
import { JobLog } from "./JobLog";
import { TestResults } from "./TestResults";
import type { AccountView, JobRunView, SandboxState, TestCaseResult } from "./types";
import { api, longDate } from "./types";
import { button, card, errorText, okText } from "./styles";

type Progress = { date: string; day: number; totalDays: number };
type Message = { kind: "ok" | "error"; text: string } | null;

export function Sandbox({ initialState }: { initialState: SandboxState }) {
  const [state, setState] = useState<SandboxState>(initialState);
  const [accounts, setAccounts] = useState<AccountView[] | null>(null);
  const [cases, setCases] = useState<TestCaseResult[] | null>(null);
  const [runs, setRuns] = useState<JobRunView[] | null>(null);
  const [loadError, setLoadError] = useState<Record<string, string | null>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(async () => {
    const load = async <T,>(key: string, url: string, set: (v: T) => void) => {
      try {
        set(await api<T>(url));
        setLoadError((e) => ({ ...e, [key]: null }));
      } catch (e) {
        setLoadError((prev) => ({ ...prev, [key]: (e as Error).message }));
      }
    };
    await Promise.all([
      load<SandboxState>("state", "/api/state", setState),
      load<AccountView[]>("accounts", "/api/accounts", setAccounts),
      load<{ cases: TestCaseResult[] }>("results", "/api/test-results", (r) => setCases(r.cases)),
      load<JobRunView[]>("runs", "/api/job-runs", setRuns),
    ]);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ kind: "ok", text });
    } catch (e) {
      setMessage({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const startSession = () => run(async () => {
    await api("/api/sessions/start", {});
    return "Session started. A snapshot was saved.";
  });

  const endSession = () => run(async () => {
    await api("/api/sessions/end", {});
    setSelected(null);
    setCreating(false);
    return "Session ended. The sandbox was restored to the snapshot.";
  });

  const reset = () => {
    if (!confirm("Delete all sandbox data and reseed the 6 test accounts?")) return;
    run(async () => {
      await api("/api/reset", {});
      setSelected(null);
      setCreating(false);
      return "Sandbox reset to the seed data.";
    });
  };

  const shift = (targetDate: string) => run(async () => {
    setTarget(targetDate);
    const res = await fetch("/api/time-shift", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetDate }),
    });
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? `Time shift failed with status ${res.status}`);
    }
    setState((s) => ({ ...s, timeShiftActive: true }));

    // One JSON object per line: progress, then done or error.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let last: Record<string, unknown> | null = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if ("day" in msg) setProgress(msg);
        else last = msg;
      }
    }
    if (!last) throw new Error("Time shift ended without a result");
    if (last.error) throw new Error(String(last.error));
    return `Time shift complete. Final date: ${last.finalDate}. Days shifted: ${last.days}. Jobs executed: ${last.jobsRun}.`;
  });

  const selectedAccount = accounts?.find((a) => a.accountNumber === selected) ?? null;
  const shifting = busy && progress !== null && state.timeShiftActive;
  const pct = progress ? Math.round((progress.day / progress.totalDays) * 100) : 0;

  return (
    <main style={{ fontFamily: "sans-serif", padding: 20, maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ background: "#b00020", color: "#fff", fontWeight: "bold", padding: 8, marginBottom: 16, textAlign: "center" }}>
        SANDBOX ENVIRONMENT – TEST DATA ONLY
      </div>

      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
        <h1 style={{ margin: 0 }}>TimeShift Sandbox</h1>
        <p style={{ fontSize: 20, margin: 0 }}>
          <strong>{`${longDate(state.currentDate)} 12:00 AM ET`}</strong>
        </p>
      </header>
      {loadError.state && <p style={errorText}>Error: {loadError.state}</p>}

      <section style={{ ...card, marginTop: 16 }}>
        <p style={{ marginTop: 0 }}>
          Session: <strong>{state.sessionActive ? "Active" : "Not started"}</strong>
        </p>
        <button style={button} disabled={busy || state.sessionActive} onClick={startSession}>
          Start Session
        </button>
        <button style={button} disabled={busy || !state.sessionActive} onClick={endSession}>
          End Session
        </button>
        <button style={button} disabled={busy} onClick={reset}>
          Reset
        </button>

        <div style={{ marginTop: 12 }}>
          <label>
            Target date{" "}
            <input type="date" value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy} />
          </label>{" "}
          <button style={button} disabled={busy || !state.sessionActive || !target} onClick={() => shift(target)}>
            Shift to Date
          </button>
          Quick:{" "}
          {[30, 45, 95].map((n) => (
            <button key={n} style={button} disabled={busy || !state.sessionActive} onClick={() => shift(addDays(state.currentDate, n))}>
              +{n} days
            </button>
          ))}
          {!state.sessionActive && <span> Start a session to shift time.</span>}
        </div>

        {progress && (
          <div style={{ marginTop: 12 }}>
            <div style={{ background: "#eee", height: 12, borderRadius: 6, overflow: "hidden" }}>
              <div style={{ background: "#1565c0", width: `${pct}%`, height: "100%" }} />
            </div>
            <p style={{ margin: "4px 0" }}>
              {shifting ? "Processing" : "Processed"} {progress.date}: {progress.day} / {progress.totalDays} days ({pct}%)
            </p>
          </div>
        )}

        {message && <p style={message.kind === "ok" ? okText : errorText}>{message.text}</p>}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>
          Accounts{" "}
          <button
            style={button}
            disabled={!state.sessionActive}
            title={state.sessionActive ? undefined : "Start a session first"}
            onClick={() => setCreating(true)}
          >
            + Create Account
          </button>
        </h2>
        {loadError.accounts ? (
          <p style={errorText}>Error: {loadError.accounts}</p>
        ) : (
          <AccountList accounts={accounts} selected={selected} onSelect={(n) => { setSelected(n); setCreating(false); }} />
        )}
      </section>

      {creating && (
        <CreateAccount
          onCancel={() => setCreating(false)}
          onCreated={async (n) => {
            setCreating(false);
            setMessage({ kind: "ok", text: `Created ${n}.` });
            await refresh();
            setSelected(n);
          }}
        />
      )}

      {selectedAccount && (
        <AccountDetail
          account={selectedAccount}
          sessionActive={state.sessionActive && !busy}
          version={version}
          onChanged={refresh}
          onClose={() => setSelected(null)}
        />
      )}

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Test Results</h2>
        <p style={{ marginTop: 0, color: "#555" }}>
          Expected values for {state.currentDate} are recalculated from the seed data plus your deposits and withdrawals,
          separately from the job code.
        </p>
        <TestResults cases={cases} error={loadError.results ?? null} />
      </section>

      <section style={card}>
        <details>
          <summary style={{ cursor: "pointer", fontWeight: "bold" }}>View Logs (last 100 job runs)</summary>
          <JobLog runs={runs} error={loadError.runs ?? null} />
        </details>
      </section>
    </main>
  );
}
