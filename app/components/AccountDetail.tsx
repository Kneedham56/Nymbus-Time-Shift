"use client";

import { useEffect, useState } from "react";
import type { AccountView, TransactionView } from "./types";
import { api, statusLabel, typeLabel } from "./types";

type Props = {
  account: AccountView;
  sessionActive: boolean;
  /** Changes whenever sandbox data changes, so the history reloads. */
  version: number;
  onChanged: () => void;
  onClose: () => void;
};

const TX_LABELS: Record<string, string> = {
  DEPOSIT: "Deposit",
  WITHDRAWAL: "Withdrawal",
  INTEREST_CREDIT: "Interest Credit",
  MONTHLY_FEE: "Monthly Maintenance Fee",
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

  useEffect(() => {
    setAmount("");
    setActionError(null);
  }, [account.accountNumber]);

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

  const fields: [string, string][] = [
    ["Type", typeLabel(account.accountType)],
    ["Status", statusLabel(account.status)],
    ["Opened", account.openingDate],
    ["Annual interest rate", `${account.annualRatePercent}%`],
    ["Posted balance", `$${account.posted}`],
    ["Accrued interest", `$${account.accrued}`],
  ];
  if (account.accountType === "CD") fields.push(["Maturity date", account.maturityDate ?? "—"]);
  if (account.accountType === "SAVINGS") fields.push(["Fee waiver override", account.feeWaiverOverride ? "Yes" : "No"]);
  if (account.accountType === "HYSA") {
    fields.push(["Referral bonus eligible", account.referralBonusActive ? "Yes (3+ linked accounts)" : "No (fewer than 3 linked)"]);
    fields.push(["Linked accounts", account.linkedAccounts.join(", ") || "None"]);
  }

  const cdLocked = account.accountType === "CD" && account.status !== "MATURED";

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2 className="mono">{account.accountNumber}</h2>
          <p>Account details and transaction history</p>
        </div>
        <button className="btn btn-sm" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="card-body">
        {account.status === "MATURED" && <div className="notice">Matured: this CD has paid its final interest and no longer accrues.</div>}
        {account.feeWaiverOverride && <div className="notice">Fee Waiver Active: no monthly maintenance fee, whatever the balance.</div>}
        {account.referralBonusActive && <div className="notice">Referral Bonus Active: +0.10% annual interest rate</div>}

        <div className="detail-grid">
          {fields.map(([k, v]) => (
            <div key={k}>
              <div className="field-label">{k}</div>
              <div className="field-value">{v}</div>
            </div>
          ))}
        </div>

        <h3 style={{ marginBottom: 8 }}>Deposit or withdraw</h3>
        {cdLocked ? (
          <p className="muted">Deposits and withdrawals are not allowed on CDs until maturity.</p>
        ) : (
          <div className="row">
            <input aria-label="Amount in dollars" placeholder="Amount, e.g. 100.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button className="btn btn-primary" disabled={busy || !sessionActive} onClick={() => move("deposit")}>
              Deposit
            </button>
            <button className="btn" disabled={busy || !sessionActive} onClick={() => move("withdraw")}>
              Withdraw
            </button>
            {!sessionActive && <span className="muted">Start a session first.</span>}
          </div>
        )}
        {actionError && <div className="alert alert-error">{actionError}</div>}

        <h3 style={{ margin: "20px 0 8px" }}>Transactions</h3>
        {txError && <p className="error-text">Error: {txError}</p>}
        {!txError && txs === null && <p className="muted">Loading transactions…</p>}
        {txs && txs.length === 0 && <p className="muted">No transactions yet. Interest posts on the last banking day of each month.</p>}
        {txs && txs.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Date (ET)</th>
                <th>Type</th>
                <th>Description</th>
                <th className="num">Amount</th>
                <th className="num">Balance after</th>
              </tr>
            </thead>
            <tbody>
              {txs.map((t) => (
                <tr key={t.id}>
                  <td>{t.date} 12:00 AM</td>
                  <td>{TX_LABELS[t.type] ?? t.type}</td>
                  <td className="muted">{t.description}</td>
                  <td className="num">${t.amount}</td>
                  <td className="num">${t.balanceAfter}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
