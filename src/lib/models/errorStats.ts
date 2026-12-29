import type { ModelErrorStat } from "../types";

/**
 * Per-model failure tracking. Every failed reply increments the model's
 * consecutive-error streak; a successful reply resets the streak. After
 * MODEL_ERROR_MARK_THRESHOLD consecutive failures the model is marked
 * as repeatedly failing in the picker (badge + last-error tooltip).
 * Pure helpers — the store owns the state, these own the transitions.
 */

/** Consecutive failures required before a model is marked. */
export const MODEL_ERROR_MARK_THRESHOLD = 3;

export type ModelErrorStats = Record<string, ModelErrorStat>;

export function errorStatKey(providerId: string, modelId: string): string {
  return `${providerId}:${modelId}`;
}

export function isErrorMarked(stat: ModelErrorStat | undefined): boolean {
  return !!stat && stat.consecutive >= MODEL_ERROR_MARK_THRESHOLD;
}

/** Immutable: record one failure for `key`. */
export function withModelError(
  stats: ModelErrorStats,
  key: string,
  title: string,
  now: number = Date.now(),
): ModelErrorStats {
  const prev = stats[key];
  return {
    ...stats,
    [key]: {
      errors: (prev?.errors ?? 0) + 1,
      consecutive: (prev?.consecutive ?? 0) + 1,
      lastErrorAt: now,
      lastError: title,
    },
  };
}

/** Immutable: a successful reply clears the consecutive streak (lifetime
 *  error count and last-error info are kept for context). Returns the
 *  input unchanged when there is nothing to reset. */
export function withModelSuccess(stats: ModelErrorStats, key: string): ModelErrorStats {
  const prev = stats[key];
  if (!prev || prev.consecutive === 0) return stats;
  return { ...stats, [key]: { ...prev, consecutive: 0 } };
}

/** Coerce untrusted persisted/imported data into clean stats. */
export function sanitizeModelErrorStats(raw: unknown): ModelErrorStats {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: ModelErrorStats = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const e = value as Record<string, unknown>;
    const clean = (v: unknown): number =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
    const errors = clean(e.errors);
    const consecutive = clean(e.consecutive);
    const lastErrorAt =
      typeof e.lastErrorAt === "number" && Number.isFinite(e.lastErrorAt)
        ? Math.max(0, e.lastErrorAt)
        : 0;
    if (!errors && !consecutive && !lastErrorAt) continue;
    out[key] = {
      errors,
      consecutive,
      lastErrorAt,
      ...(typeof e.lastError === "string" && e.lastError
        ? { lastError: e.lastError.slice(0, 120) }
        : {}),
    };
  }
  return out;
}
