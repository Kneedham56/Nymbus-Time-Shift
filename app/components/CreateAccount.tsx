"use client";

import { useState } from "react";
import { api } from "./types";
import { button, card, errorText } from "./styles";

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

  const row = { display: "block", marginBottom: 8 };
  return (
    <form style={card} onSubmit={submit}>
      <h2 style={{ marginTop: 0 }}>Create Account</h2>
      <label style={row}>
        Account type{" "}
        <select value={accountType} onChange={(e) => setType(e.target.value)}>
          <option value="CD">CD</option>
          <option value="SAVINGS">Savings</option>
          <option value="HYSA">HYSA</option>
        </select>
      </label>
      <label style={row}>
        Initial balance ($) <input required value={initialBalance} onChange={(e) => setBalance(e.target.value)} placeholder="1000.00" />
      </label>
      <label style={row}>
        Annual interest rate (%) <input required value={annualRatePercent} onChange={(e) => setRate(e.target.value)} placeholder="2.00" />
      </label>
      {accountType === "CD" && (
        <label style={row}>
          Maturity date <input required type="date" value={maturityDate} onChange={(e) => setMaturity(e.target.value)} />
        </label>
      )}
      {accountType === "SAVINGS" && (
        <label style={row}>
          <input type="checkbox" checked={feeWaiverOverride} onChange={(e) => setWaiver(e.target.checked)} /> Fee waiver override
        </label>
      )}
      <button style={button} type="submit" disabled={busy}>
        {busy ? "Creating…" : "Create"}
      </button>
      <button style={button} type="button" onClick={onCancel}>
        Cancel
      </button>
      {error && <p style={errorText}>{error}</p>}
    </form>
  );
}
