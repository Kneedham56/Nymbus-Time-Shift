"use client";

import type { AccountView } from "./types";
import { statusLabel, typeLabel } from "./types";

type Props = {
  accounts: AccountView[] | null;
  selected: string | null;
  onSelect: (accountNumber: string) => void;
};

export function AccountList({ accounts, selected, onSelect }: Props) {
  if (accounts === null) return <p className="muted">Loading accounts…</p>;
  if (accounts.length === 0) return <p className="muted">No accounts. Use Reset sandbox to reload the test accounts.</p>;

  return (
    <table className="clickable">
      <thead>
        <tr>
          <th>Account</th>
          <th>Type</th>
          <th className="num">Posted balance</th>
          <th className="num">Accrued interest</th>
          <th className="num">Total</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {accounts.map((a) => (
          <tr key={a.accountNumber} onClick={() => onSelect(a.accountNumber)} className={a.accountNumber === selected ? "selected" : undefined}>
            <td className="mono">{a.accountNumber}</td>
            <td>
              {typeLabel(a.accountType)} <span className="muted">· {a.annualRatePercent}%</span>
            </td>
            <td className="num">${a.posted}</td>
            <td className="num">${a.accrued}</td>
            <td className="num">
              <strong>${a.total}</strong>
            </td>
            <td>
              <span className={`pill ${a.status === "MATURED" ? "pill-gray" : "pill-green"}`}>{statusLabel(a.status)}</span>
              {a.feeWaiverOverride && <span className="pill pill-amber">Fee Waiver Active</span>}
              {a.referralBonusActive && <span className="pill pill-blue">Referral Bonus +0.10%</span>}
              {a.modified && <span className="pill pill-gray">Changed by you</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
