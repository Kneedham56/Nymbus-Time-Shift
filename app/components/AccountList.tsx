"use client";

import type { AccountView } from "./types";
import { statusLabel, typeLabel } from "./types";
import { badge, num, table, td, th } from "./styles";

type Props = {
  accounts: AccountView[] | null;
  selected: string | null;
  onSelect: (accountNumber: string) => void;
};

export function AccountList({ accounts, selected, onSelect }: Props) {
  if (accounts === null) return <p>Loading accounts…</p>;
  if (accounts.length === 0) return <p>No accounts. Use Reset to reseed the sandbox.</p>;

  return (
    <table style={table}>
      <thead>
        <tr>
          <th style={th}>Account</th>
          <th style={th}>Type</th>
          <th style={{ ...th, textAlign: "right" }}>Posted</th>
          <th style={{ ...th, textAlign: "right" }}>Accrued</th>
          <th style={{ ...th, textAlign: "right" }}>Balance</th>
          <th style={th}>Status</th>
        </tr>
      </thead>
      <tbody>
        {accounts.map((a) => (
          <tr
            key={a.accountNumber}
            onClick={() => onSelect(a.accountNumber)}
            style={{ cursor: "pointer", background: a.accountNumber === selected ? "#eef4ff" : undefined }}
          >
            <td style={td}>
              {a.accountNumber}
              {a.modified && <span style={badge("#888")}>modified</span>}
            </td>
            <td style={td}>{typeLabel(a.accountType)}</td>
            <td style={num}>${a.posted}</td>
            <td style={num}>${a.accrued}</td>
            <td style={num}>${a.total}</td>
            <td style={td}>
              {statusLabel(a.status)}
              {a.feeWaiverOverride && <span style={badge("#6a4c93")}>Fee Waiver Active</span>}
              {a.referralBonusActive && <span style={badge("#1b6e20")}>Referral Bonus</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
