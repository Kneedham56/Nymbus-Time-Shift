import type { AccountView } from "@/lib/accounts";
import type { TestCaseResult } from "@/lib/resultsChecker";

export type { AccountView, TestCaseResult };

export type SandboxState = { currentDate: string; sessionActive: boolean; timeShiftActive: boolean };

export type TransactionView = {
  id: string;
  date: string;
  createdAt: string;
  type: string;
  amount: string;
  balanceAfter: string;
  description: string;
};

export type JobRunView = {
  jobName: string;
  sandboxDate: string;
  status: string;
  errorMessage: string | null;
  executedAt: string;
};

/** fetch wrapper: returns parsed JSON or throws the API's error message. */
export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({ error: `Request failed with status ${res.status}` }));
  if (!res.ok) throw new Error(data.error ?? `Request failed with status ${res.status}`);
  return data as T;
}

const TYPE_LABELS: Record<string, string> = { CD: "CD", SAVINGS: "Savings", HYSA: "HYSA" };
export const typeLabel = (t: string) => TYPE_LABELS[t] ?? t;
export const statusLabel = (s: string) => (s === "MATURED" ? "Matured" : "Active");

/** "2027-01-04" -> "Monday, January 4, 2027", formatted in UTC so the day never shifts. */
export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
