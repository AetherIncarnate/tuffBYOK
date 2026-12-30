"use client";

import { buildBackupJson } from "@/lib/cloud/cloudBackup";
import { parseBackup, type BackupFile } from "@/lib/storage/backup";
import { storage } from "@/lib/storage/indexedDb";
import { useStore } from "@/store/useStore";
import { getSupabase } from "./client";
import {
  decideSync,
  hashPayload,
  parseSyncRecord,
  remoteHasKeys,
  stripKeysFromPayload,
  type SyncRecord,
} from "./syncLogic";

/**
 * Cross-device sync engine.
 *
 * While signed in, the full TuffBYOK backup payload (settings, threads,
 * messages) is kept in the signed-in user's `user_data` row in Supabase
 * Postgres (RLS: only the owner can read/write it). Signing in on another
 * device downloads that row and restores it — chats and settings follow
 * the account. Last-write-wins by `updated_at`.
 *
 * Requires the one-time SQL table setup documented in the README.
 */

const TABLE = "user_data";
const PREFS_KEY = "tuffbyok-sync-prefs";
const recordKey = (userId: string) => `tuffbyok-sync:${userId}`;

// ─── Preferences ─────────────────────────────────────────────────────────────

export interface SyncPrefs {
  autoSync: boolean;
  includeApiKeys: boolean;
}

export function loadSyncPrefs(): SyncPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const o = JSON.parse(raw) as Partial<SyncPrefs>;
      return {
        autoSync: o.autoSync !== false,
        includeApiKeys: o.includeApiKeys === true,
      };
    }
  } catch {
    // fall through to defaults
  }
  return { autoSync: true, includeApiKeys: false };
}

export function saveSyncPrefs(patch: Partial<SyncPrefs>): SyncPrefs {
  const next = { ...loadSyncPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable — prefs just won't persist
  }
  return next;
}

// ─── Status (for the Account tab UI) ─────────────────────────────────────────

export interface SyncStatus {
  userId: string | null;
  state: "idle" | "syncing" | "error";
  lastSyncedAt: string | null;
  error: string | null;
}

let status: SyncStatus = { userId: null, state: "idle", lastSyncedAt: null, error: null };
const listeners = new Set<(s: SyncStatus) => void>();

export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeSyncStatus(cb: (s: SyncStatus) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((f) => f(status));
}

// ─── Records ─────────────────────────────────────────────────────────────────

function loadRecord(userId: string): SyncRecord | null {
  try {
    return parseSyncRecord(localStorage.getItem(recordKey(userId)));
  } catch {
    return null;
  }
}

function saveRecord(userId: string, record: SyncRecord) {
  try {
    localStorage.setItem(recordKey(userId), JSON.stringify(record));
  } catch {
    // ignore
  }
}

function latestOf(record: SyncRecord | null): string | null {
  if (!record) return null;
  const candidates = [record.lastPushedAt, record.lastPulledAt].filter(Boolean) as string[];
  return candidates.length ? candidates.sort().at(-1) ?? null : null;
}

// ─── Backend (PostgREST via supabase-js) ─────────────────────────────────────

function friendlyError(error: { message: string; code?: string }): string {
  const msg = error.message ?? "";
  if (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (msg.includes(TABLE) && (msg.includes("schema cache") || msg.includes("does not exist")))
  ) {
    return `Sync table "${TABLE}" not found yet — run the one-time SQL in the README (Supabase SQL Editor), then Sync now.`;
  }
  return msg || "Sync request failed.";
}

interface RemoteRow {
  data: BackupFile;
  updatedAt: string;
}

async function fetchRemote(userId: string): Promise<RemoteRow | null> {
  const sb = getSupabase();
  if (!sb) throw new Error("Auth is unavailable in this environment.");
  const { data, error } = await sb
    .from(TABLE)
    .select("data,updated_at")
    .eq("user_id", userId)
    .limit(1);
  if (error) throw new Error(friendlyError(error));
  const row = (Array.isArray(data) ? data[0] : null) as
    | { data: BackupFile; updated_at: string }
    | null
    | undefined;
  if (!row) return null;
  return { data: row.data, updatedAt: row.updated_at };
}

async function pushRemote(userId: string, payload: BackupFile): Promise<string> {
  const sb = getSupabase();
  if (!sb) throw new Error("Auth is unavailable in this environment.");
  const now = new Date().toISOString();
  const { error } = await sb
    .from(TABLE)
    .upsert({ user_id: userId, data: payload, updated_at: now }, { onConflict: "user_id" });
  if (error) throw new Error(friendlyError(error));
  return now;
}

// ─── Local payload ───────────────────────────────────────────────────────────

async function buildLocalPayload(includeKeys: boolean): Promise<{ payload: BackupFile; hash: string }> {
  const json = await buildBackupJson();
  let payload = parseBackup(json);
  if (!includeKeys) payload = stripKeysFromPayload(payload);
  return { payload, hash: hashPayload(JSON.stringify(payload)) };
}

async function pullRemote(payload: BackupFile) {
  const state = useStore.getState();
  const keepLocalKeys = !remoteHasKeys(payload)
    ? { apiKeys: state.apiKeys, customEndpoints: state.customEndpoints }
    : null;
  await storage.importAll({ threads: payload.threads, messages: payload.messages });
  state.applyImportedSettings(payload.settings);
  if (keepLocalKeys) {
    // The synced copy was uploaded without keys — don't wipe this device's.
    useStore.setState(keepLocalKeys);
  }
  await state.refreshThreads();
}

// ─── Core sync pass ──────────────────────────────────────────────────────────

/** One pull-or-push decision pass for the given user. Returns success. */
export async function syncNow(userId: string): Promise<boolean> {
  const prefs = loadSyncPrefs();
  // While the vault is locked the in-memory key fields are empty by design;
  // never let a sync pass read them as "keys deleted" or push empties.
  if (useStore.getState().vaultLocked) return false;
  setStatus({ userId, state: "syncing", error: null });
  try {
    const record = loadRecord(userId);
    const { payload, hash } = await buildLocalPayload(prefs.includeApiKeys);
    const localDirty = hash !== (record?.lastHash ?? null);
    const remote = await fetchRemote(userId);
    const decision = decideSync({
      remoteUpdatedAt: remote?.updatedAt ?? null,
      record,
      localDirty,
    });

    let next: SyncRecord = record ?? { lastPulledAt: null, lastPushedAt: null, lastHash: null };
    if (decision === "pull" && remote) {
      await pullRemote(remote.data);
      // Hash what we now hold locally so the restore doesn't re-trigger a push.
      const after = await buildLocalPayload(prefs.includeApiKeys);
      next = { ...next, lastPulledAt: remote.updatedAt, lastHash: after.hash };
    } else if (decision === "push") {
      const now = await pushRemote(userId, payload);
      next = { ...next, lastPushedAt: now, lastHash: hash };
    }
    saveRecord(userId, next);
    setStatus({ state: "idle", lastSyncedAt: latestOf(next), error: null });
    return true;
  } catch (e) {
    setStatus({
      state: "error",
      error: e instanceof Error ? e.message : "Sync failed.",
    });
    return false;
  }
}

// ─── Engine lifecycle ────────────────────────────────────────────────────────

/** Start syncing for a signed-in user: initial pass, debounced pushes on
 *  local changes, and a pull-check when the tab regains focus. Returns a
 *  stop function (call on sign-out / account switch). */
export function startSupabaseSync(userId: string): () => void {
  setStatus({
    userId,
    state: "idle",
    error: null,
    lastSyncedAt: latestOf(loadRecord(userId)),
  });

  let stopped = false;
  let timer: number | null = null;

  if (loadSyncPrefs().autoSync) {
    void syncNow(userId);
  }

  const schedule = () => {
    if (stopped) return;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      if (!stopped && loadSyncPrefs().autoSync) void syncNow(userId);
    }, 2500);
  };

  const unsubscribe = useStore.subscribe(schedule);
  const onFocus = () => {
    if (!stopped && loadSyncPrefs().autoSync) void syncNow(userId);
  };
  window.addEventListener("focus", onFocus);

  return () => {
    stopped = true;
    unsubscribe();
    if (timer) window.clearTimeout(timer);
    window.removeEventListener("focus", onFocus);
    if (status.userId === userId) {
      setStatus({ userId: null, state: "idle", error: null, lastSyncedAt: null });
    }
  };
}
