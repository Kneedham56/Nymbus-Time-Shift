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

  // Where the user is in the workflow, for the step guide.
  const resultsRan = cases !== null && cases.some((c) => c.status !== "NOT_RUN");
  const step = !state.sessionActive ? 1 : resultsRan ? 3 : 2;
  const steps = [
    ["1. Start a session", "Saves a snapshot of all accounts so you can undo everything later."],
    ["2. Move the clock forward", "Pick a date or +30 / +45 / +95 days. Every day's jobs run in order."],
    ["3. Review the results", "Compare actual balances with independently calculated expected values."],
    ["4. End the session", "Restores the snapshot. The clock returns to the session start."],
  ];
  const disabledReason = !state.sessionActive ? "Start a session first" : undefined;

  return (
    <>
      <div className="banner">SANDBOX ENVIRONMENT – TEST DATA ONLY</div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            TimeShift Sandbox
            <small>Nymbus internal QA tool</small>
          </div>
          <div className="clock">
            <div className="clock-label">Sandbox date</div>
            <div className="clock-value">{`${longDate(state.currentDate)} 12:00 AM ET`}</div>
          </div>
        </div>
      </header>

      <main className="page">
        <h1 className="purpose">
          Move this test bank&apos;s clock forward to confirm that daily interest, month-end posting, maintenance fees, and
          referral bonuses run correctly, without waiting months in real time.
        </h1>
        {loadError.state && <div className="alert alert-error">Error: {loadError.state}</div>}

        <ol className="steps" style={{ listStyle: "none", padding: 0 }}>
          {steps.map(([title, text], i) => (
            <li key={title} className={`step${i + 1 === step ? " current" : ""}${i + 1 < step ? " done" : ""}`}>
              <strong>{title}</strong>
              {text}
            </li>
          ))}
        </ol>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Session and clock</h2>
              <p>
                Session:{" "}
                <span className={`pill ${state.sessionActive ? "pill-green" : "pill-gray"}`}>
                  {state.sessionActive ? "Active" : "Not started"}
                </span>
              </p>
            </div>
            <div className="row">
              {state.sessionActive ? (
                <button className="btn" disabled={busy} onClick={endSession}>
                  End session and restore
                </button>
              ) : (
                <button className="btn btn-primary" disabled={busy} onClick={startSession}>
                  Start session
                </button>
              )}
              <button className="btn btn-danger" disabled={busy} onClick={reset} title="Delete all data and reload the 6 test accounts">
                Reset sandbox
              </button>
            </div>
          </div>
          <div className="card-body">
            <div className="controls">
              <div className="control-group">
                <h3>Quick shift</h3>
                <div className="row">
                  {[30, 45, 95].map((n) => (
                    <button
                      key={n}
                      className="btn btn-primary"
                      disabled={busy || !state.sessionActive}
                      title={disabledReason}
                      onClick={() => shift(addDays(state.currentDate, n))}
                    >
                      +{n} days
                    </button>
                  ))}
                </div>
              </div>
              <div className="control-group">
                <h3>Shift to a specific date</h3>
                <div className="row">
                  <input type="date" aria-label="Target date" value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy} />
                  <button className="btn" disabled={busy || !state.sessionActive || !target} title={disabledReason} onClick={() => shift(target)}>
                    Shift to date
                  </button>
                </div>
              </div>
            </div>
            {!state.sessionActive && <p className="hint">Start a session to move the clock, make deposits, or create accounts.</p>}

            {progress && (
              <div className="progress">
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <p>
                  {shifting ? "Processing" : "Processed"} {progress.date}: day {progress.day} of {progress.totalDays} ({pct}%)
                </p>
              </div>
            )}

            {message && <div className={`alert ${message.kind === "ok" ? "alert-ok" : "alert-error"}`}>{message.text}</div>}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Test results</h2>
              <p>
                Expected values for {state.currentDate} are recalculated from the seed data plus your deposits and withdrawals,
                separately from the job code.
              </p>
            </div>
          </div>
          <div className="card-body">
            <TestResults cases={cases} error={loadError.results ?? null} />
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Accounts</h2>
              <p>Click an account to see its transactions, deposit, or withdraw.</p>
            </div>
            <button className="btn" disabled={!state.sessionActive} title={disabledReason} onClick={() => setCreating(true)}>
              + Create account
            </button>
          </div>
          {loadError.accounts ? (
            <div className="card-body">
              <p className="error-text">Error: {loadError.accounts}</p>
            </div>
          ) : (
            <AccountList
              accounts={accounts}
              selected={selected}
              onSelect={(n) => {
                setSelected(n);
                setCreating(false);
              }}
            />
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

        <section className="card">
          <details>
            <summary>Job log (last 100 runs)</summary>
            <JobLog runs={runs} error={loadError.runs ?? null} />
          </details>
        </section>
      </main>
    </>
  );
}
