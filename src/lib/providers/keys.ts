import type { ResolvedProvider } from "../types";

/**
 * Dual-key (primary + backup) selection and failover classification.
 *
 * Each provider may carry up to two API keys. Requests go out with the
 * currently preferred key; when a request fails *before any output has
 * streamed* with an auth/quota/rate-limit error, the caller retries once
 * with the backup key and flips the in-memory preference so subsequent
 * requests start with the key that worked.
 */

export interface ProviderKeys {
  apiKey: string;
  fallbackApiKey?: string;
  /** 0 = primary key, 1 = backup key (index into the deduped key list) */
  apiKeyIndex: 0 | 1;
}

/** Preferred key index per provider for this page session. */
const cursorByProvider = new Map<string, 0 | 1>();

export function keyIndexFor(providerId: string): 0 | 1 {
  return cursorByProvider.get(providerId) ?? 0;
}

export function noteKeySuccess(providerId: string, index: number): void {
  cursorByProvider.set(providerId, index === 1 ? 1 : 0);
}

export function noteKeyFailure(providerId: string, index: number): void {
  cursorByProvider.set(providerId, index === 1 ? 0 : 1);
}

/** Pick the active key (respecting the failover cursor) plus the other
 *  key as fallback, when two distinct keys are configured. */
export function pickProviderKeys(
  providerId: string,
  primary: string | undefined | null,
  secondary: string | undefined | null,
): ProviderKeys {
  const list: string[] = [];
  for (const raw of [primary, secondary]) {
    const k = raw?.trim() ?? "";
    if (k && !list.includes(k)) list.push(k);
  }
  if (list.length === 0) return { apiKey: "", apiKeyIndex: 0 };
  const idx = Math.min(keyIndexFor(providerId), list.length - 1) as 0 | 1;
  return {
    apiKey: list[idx],
    fallbackApiKey: list.length > 1 ? list[1 - idx] : undefined,
    apiKeyIndex: idx,
  };
}

/** The same provider config with apiKey/fallbackApiKey swapped, or null
 *  when no backup key is configured. */
export function swappedProviderKeys(provider: ResolvedProvider): ResolvedProvider | null {
  if (!provider.fallbackApiKey) return null;
  return {
    ...provider,
    apiKey: provider.fallbackApiKey,
    fallbackApiKey: provider.apiKey || undefined,
    apiKeyIndex: provider.apiKeyIndex === 1 ? 0 : 1,
  };
}

const KEY_FAILURE_RE =
  /unauthorized|(?:invalid|incorrect)[ _-]?(?:api[ _-]?)?key|api[ _-]?key[^.]{0,24}(?:invalid|incorrect|expired|revoked)|quota|rate[ _-]?limit|too many requests|insufficient[ _-]?(?:quota|credits?|balance|funds?)|out of credits?|credits? (?:are )?(?:exhausted|depleted)|billing|payment required|exceeded your current quota|permission denied|access denied|forbidden/i;

/** True when the error looks like the *key* failed (auth rejected, quota
 *  exhausted, rate limited) rather than the request/model — i.e. worth
 *  one retry with the backup key. Aborts and network errors never rotate:
 *  the other key would fail identically. */
export function isKeyFailureWorthy(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if (typeof DOMException !== "undefined" && err instanceof DOMException) return false;
  const status = (err as { status?: unknown }).status;
  if (status === 401 || status === 403 || status === 429) return true;
  if (err instanceof Error) return KEY_FAILURE_RE.test(err.message);
  return false;
}
