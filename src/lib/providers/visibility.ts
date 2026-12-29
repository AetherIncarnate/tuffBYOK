/** Provider-visibility rules for the model picker. Pure helpers (no store
 *  or DOM access) so the logic can be unit-tested outside the app. */

export interface ProviderVisibilityPrefs {
  /** hide providers with no API key configured */
  hideUnconfigured: boolean;
  /** hide local/loopback providers (Ollama, localhost endpoints) */
  hideLocal: boolean;
  /** individually hidden provider ids (`custom:<id>` for custom endpoints) */
  hiddenIds: string[];
}

export function isLoopbackUrl(url: string): boolean {
  return /localhost|127\.0\.0\.1|\[::1\]/.test(url);
}

/** Should this provider appear in the model picker? */
export function isProviderVisible(
  providerId: string,
  prefs: ProviderVisibilityPrefs,
  opts: { hasKey: boolean; isLocal: boolean },
): boolean {
  if (prefs.hiddenIds.includes(providerId)) return false;
  if (prefs.hideLocal && opts.isLocal) return false;
  if (prefs.hideUnconfigured && !opts.hasKey) return false;
  return true;
}
