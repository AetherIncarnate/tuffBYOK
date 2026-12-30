// Optional spend budget caps, checked against the lifetime estimated-spend
// counters (Settings → Data & Backup to reset). 0 disables a cap.
// The hard cap refuses new requests before they leave the device; the soft
// cap only warns. Spend is estimated from public list pricing, so caps are
// guardrails, not exact billing limits.

export interface BudgetCaps {
  warnUsd: number;
  hardUsd: number;
}

/** Coerce any persisted/input value into a sane cap (0 = off). */
export function sanitizeBudgetUsd(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, 1_000_000);
}

export type BudgetStatus = "ok" | "warn" | "over";

export function budgetStatus(spendUsd: number, caps: BudgetCaps): BudgetStatus {
  if (caps.hardUsd > 0 && spendUsd >= caps.hardUsd) return "over";
  if (caps.warnUsd > 0 && spendUsd >= caps.warnUsd) return "warn";
  return "ok";
}
