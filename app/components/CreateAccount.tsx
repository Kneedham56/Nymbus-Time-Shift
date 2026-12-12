"use client";

import { useState } from "react";
import { api } from "./types";

type Props = { onCreated: (accountNumber: string) => void; onCancel: () => void };

export function CreateAccount({ onCreated, onCancel }: Props) {
  const [accountType, setType] = useState("SAVINGS");
  const [initialBalance, setBalance] = useState("");
  const [annualRatePercent, setRate] = useState("");
  const [maturityDate, setMaturity] = useState("");
  const [feeWaiverOverride, setWaiver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api<{ accountNumber: string }>("/api/accounts", {
        accountType,
        initialBalance,
        annualRatePercent,
        maturityDate: accountType === "CD" ? maturityDate : undefined,
        feeWaiverOverride: accountType === "SAVINGS" ? feeWaiverOverride : undefined,
      });
      onCreated(created.accountNumber);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="card-head">
        <div>
          <h2>Create test account</h2>
          <p>Opens today on the sandbox clock with a TEST- account number. Removed when the session ends.</p>
        </div>
      </div>
      <div className="card-body">
        <div className="form-grid">
          <label>
            Account type
            <select value={accountType} onChange={(e) => setType(e.target.value)}>
              <option value="CD">CD</option>
              <option value="SAVINGS">Savings</option>
              <option value="HYSA">HYSA</option>
            </select>
          </label>
          <label>
            Initial balance ($)
            <input required value={initialBalance} onChange={(e) => setBalance(e.target.value)} placeholder="1000.00" />
          </label>
          <label>
            Annual interest rate (%)
            <input required value={annualRatePercent} onChange={(e) => setRate(e.target.value)} placeholder="2.00" />
          </label>
          {accountType === "CD" && (
            <label>
              Maturity date
              <input required type="date" value={maturityDate} onChange={(e) => setMaturity(e.target.value)} />
            </label>
          )}
          {accountType === "SAVINGS" && (
            <label className="check">
              <input type="checkbox" checked={feeWaiverOverride} onChange={(e) => setWaiver(e.target.checked)} /> Fee waiver override
            </label>
          )}
        </div>
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "Creating…" : "Create account"}
          </button>
          <button className="btn" type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </form>
  );
}
