"use client";

import { useEffect, useState } from "react";
import type { AccountView, TransactionView } from "./types";
import { api, statusLabel, typeLabel } from "./types";
import { button, card, errorText, num, table, td, th } from "./styles";

type Props = {
  account: AccountView;
  sessionActive: boolean;
  /** Changes whenever sandbox data changes, so the history reloads. */
  version: number;
  onChanged: () => void;
  onClose: () => void;
};

export function AccountDetail({ account, sessionActive, version, onChanged, onClose }: Props) {
  const [txs, setTxs] = useState<TransactionView[] | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setTxs(null);
    setTxError(null);
    api<TransactionView[]>(`/api/accounts/${encodeURIComponent(account.accountNumber)}/transactions`)
      .then((t) => !cancelled && setTxs(t))
      .catch((e: Error) => !cancelled && setTxError(e.message));
    return () => {
      cancelled = true;
    };
  }, [account.accountNumber, version]);

  async function move(kind: "deposit" | "withdraw") {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/api/accounts/${encodeURIComponent(account.accountNumber)}/${kind}`, { amount });
      setAmount("");
      onChanged();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows: [string, string][] = [
    ["Type", typeLabel(account.accountType)],
    ["Status", statusLabel(account.status)],
    ["Opening date", account.openingDate],
    ["Annual interest rate", `${account.annualRatePercent}%`],
    ["Posted balance", `$${account.posted}`],
    ["Accrued interest", `$${account.accrued}`],
  ];
  if (account.accountType === "CD") rows.push(["Maturity date", account.maturityDate ?? "—"]);
  if (account.accountType === "SAVINGS") rows.push(["Fee waiver override", account.feeWaiverOverride ? "Yes" : "No"]);
  if (account.accountType === "HYSA") {
    rows.push(["Referral bonus eligible", account.referralBonusActive ? "Yes" : "No"]);
    rows.push(["Linked accounts", account.linkedAccounts.join(", ") || "None"]);
  }

  return (
    <section style={card}>
      <h2 style={{ marginTop: 0 }}>
        {account.accountNumber}{" "}
        <button style={button} onClick={onClose}>
          Close
        </button>
      </h2>

      {account.status === "MATURED" && <p><strong>Matured</strong></p>}
      {account.feeWaiverOverride && <p><strong>Fee Waiver Active</strong></p>}
      {account.referralBonusActive && <p><strong>Referral Bonus Active: +0.10% annual interest rate</strong></p>}

      <table style={{ ...table, width: "auto", marginBottom: 12 }}>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td style={td}>{k}</td>
              <td style={td}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ marginBottom: 12 }}>
        <input
          aria-label="Amount in dollars"
          placeholder="Amount, e.g. 100.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          style={{ marginRight: 8 }}
        />
        <button style={button} disabled={busy || !sessionActive} onClick={() => move("deposit")}>
          Deposit
        </button>
        <button style={button} disabled={busy || !sessionActive} onClick={() => move("withdraw")}>
          Withdraw
        </button>
        {!sessionActive && <span> Start a session to deposit or withdraw.</span>}
        {actionError && <p style={errorText}>{actionError}</p>}
      </div>

      <h3>Transactions</h3>
      {txError && <p style={errorText}>Error: {txError}</p>}
      {!txError && txs === null && <p>Loading transactions…</p>}
      {txs && txs.length === 0 && <p>No transactions yet.</p>}
      {txs && txs.length > 0 && (
        <table style={table}>
          <thead>
            <tr>
              <th style={th}>Date</th>
              <th style={th}>Type</th>
              <th style={th}>Description</th>
              <th style={{ ...th, textAlign: "right" }}>Amount</th>
              <th style={{ ...th, textAlign: "right" }}>Balance after</th>
            </tr>
          </thead>
          <tbody>
            {txs.map((t) => (
              <tr key={t.id}>
                <td style={td}>{t.date} 12:00 AM ET</td>
                <td style={td}>{t.type.replace("_", " ")}</td>
                <td style={td}>{t.description}</td>
                <td style={num}>${t.amount}</td>
                <td style={num}>${t.balanceAfter}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
