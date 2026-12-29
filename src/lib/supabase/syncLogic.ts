import type { BackupFile } from "../storage/backup";

/**
 * Pure sync decision helpers (no browser/DOM access) so the logic can be
 * unit-tested outside the app. The engine in ./sync.ts wires these to
 * Supabase + local storage.
 *
 * Model: one row per user in the `user_data` table holding the full
 * TuffBYOK backup payload (settings + threads + messages). Last-write-wins
 * by `updated_at`; each device remembers what it last pushed/pulled and a
 * hash of the payload it last synced, to tell "remote changed elsewhere"
 * apart from "only we changed".
 */

export interface SyncRecord {
  lastPulledAt: string | null;
  lastPushedAt: string | null;
  lastHash: string | null;
}

export type SyncDecision = "pull" | "push" | "none";

export function decideSync(args: {
  remoteUpdatedAt: string | null;
  record: SyncRecord | null;
  localDirty: boolean;
}): SyncDecision {
  // Nothing on the server yet — upload this device's data.
  if (!args.remoteUpdatedAt) return "push";
  // This device has never synced with this account — adopt the account copy
  // (the "sign in on a new device" case).
  if (!args.record) return "pull";
  const remoteNewer =
    args.remoteUpdatedAt > (args.record.lastPulledAt ?? "") &&
    args.remoteUpdatedAt > (args.record.lastPushedAt ?? "");
  if (remoteNewer) return "pull";
  return args.localDirty ? "push" : "none";
}

/** Cheap change-detection hash for payload strings (djb2 ×2 + length). */
export function hashPayload(s: string): string {
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) | 0;
    h2 = ((h2 << 5) - h2 + c) | 0;
  }
  return `${(h1 >>> 0).toString(36)}.${(h2 >>> 0).toString(36)}.${s.length}`;
}

export function parseSyncRecord(raw: string | null): SyncRecord | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Partial<SyncRecord>;
    const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
    return {
      lastPulledAt: str(obj.lastPulledAt),
      lastPushedAt: str(obj.lastPushedAt),
      lastHash: str(obj.lastHash),
    };
  } catch {
    return null;
  }
}

/** Copy of the payload safe to store on the server when the user opts out
 *  of syncing API keys: provider keys cleared, custom endpoint keys/headers
 *  stripped. */
export function stripKeysFromPayload(payload: BackupFile): BackupFile {
  const settings = (payload.settings ?? {}) as Record<string, unknown>;
  const clone: Record<string, unknown> = { ...settings, apiKeys: {}, secondaryApiKeys: {} };
  if (Array.isArray(settings.customEndpoints)) {
    clone.customEndpoints = settings.customEndpoints.map((e) => {
      if (e && typeof e === "object") {
        const c = { ...(e as Record<string, unknown>) };
        c.apiKey = "";
        c.secondaryApiKey = "";
        if ("headers" in c) c.headers = undefined;
        return c;
      }
      return e;
    });
  }
  return { ...payload, settings: clone };
}

/** Does this payload carry any API keys? Used on pull to avoid wiping a
 *  device's local keys when the synced copy was uploaded key-less. */
export function remoteHasKeys(payload: BackupFile): boolean {
  const settings = (payload.settings ?? {}) as Record<string, unknown>;
  const apiKeys = settings.apiKeys as Record<string, unknown> | undefined;
  if (apiKeys && typeof apiKeys === "object") {
    if (Object.values(apiKeys).some((v) => typeof v === "string" && v.trim())) return true;
  }
  const secondaryApiKeys = settings.secondaryApiKeys as Record<string, unknown> | undefined;
  if (secondaryApiKeys && typeof secondaryApiKeys === "object") {
    if (Object.values(secondaryApiKeys).some((v) => typeof v === "string" && v.trim())) return true;
  }
  if (Array.isArray(settings.customEndpoints)) {
    for (const e of settings.customEndpoints) {
      const ep = e as { apiKey?: unknown; secondaryApiKey?: unknown } | null;
      if (typeof ep?.apiKey === "string" && ep.apiKey.trim()) return true;
      if (typeof ep?.secondaryApiKey === "string" && ep.secondaryApiKey.trim()) return true;
    }
  }
  return false;
}
