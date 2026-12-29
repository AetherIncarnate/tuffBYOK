import { useStore, type CloudProvider } from "@/store/useStore";
import { storage } from "@/lib/storage/indexedDb";
import { parseBackup, serializeBackup } from "@/lib/storage/backup";
import { decryptBackupText, encryptBackupText, isEncryptedBackup } from "./crypto";
import {
  googleDisconnect,
  googleDownload,
  googleGetAccessToken,
  googleIsConnected,
  googleUpload,
} from "./googleDrive";
import {
  getOneDriveAccessToken,
  oneDriveDisconnect,
  oneDriveDownload,
  oneDriveIsConnected,
  oneDriveUpload,
} from "./oneDrive";

/**
 * Cloud backup orchestration (experimental).
 *
 * Payload = the exact same JSON as a file export (chats + settings incl.
 * API keys), optionally AES-GCM encrypted with a passphrase, stored as a
 * single file in the provider's app-only folder. No TuffBYOK server is
 * involved — the browser talks straight to Google/Microsoft with the
 * user's own OAuth client ID.
 */

// OAuth client IDs are public identifiers (not secrets) — the authorized
// origins registered in the Google/Microsoft console are what protect them.
// The env var wins; the fallback is this deployment's own client, so cloud
// backup works out of the box on tuffbyok.vercel.app. Settings always
// overrides both.
export const GOOGLE_CLIENT_ID_ENV =
  process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID ||
  "142743166083-2300r3a8a1ug7vff4aqrl8e89f96o3ga.apps.googleusercontent.com";
export const MICROSOFT_CLIENT_ID_ENV = process.env.NEXT_PUBLIC_MICROSOFT_CLIENT_ID ?? "";

export function effectiveGoogleClientId(): string {
  return useStore.getState().googleDriveClientId.trim() || GOOGLE_CLIENT_ID_ENV;
}

export function effectiveMicrosoftClientId(): string {
  return useStore.getState().microsoftClientId.trim() || MICROSOFT_CLIENT_ID_ENV;
}

/** Full settings snapshot for export/backup payloads (kept in sync with Settings). */
export function buildSettingsSnapshot() {
  const s = useStore.getState();
  return {
    apiKeys: s.apiKeys,
    secondaryApiKeys: s.secondaryApiKeys,
    customEndpoints: s.customEndpoints,
    proxyByProvider: s.proxyByProvider,
    activeProviderId: s.activeProviderId,
    activeModelId: s.activeModelId,
    modelCache: s.modelCache,
    recentModels: s.recentModels,
    personas: s.personas,
    activePersonaId: s.activePersonaId,
    theme: s.theme,
    temperature: s.temperature,
    thinkingEnabled: s.thinkingEnabled,
    webSearchEnabled: s.webSearchEnabled,
    hideUnconfiguredProviders: s.hideUnconfiguredProviders,
    hideLocalProviders: s.hideLocalProviders,
    hiddenProviderIds: s.hiddenProviderIds,
    favoriteModels: s.favoriteModels,
    favoriteProviderIds: s.favoriteProviderIds,
    modelErrorStats: s.modelErrorStats,
    collapseThinkingWhenDone: s.collapseThinkingWhenDone,
    audioReplies: s.audioReplies,
    audioVoice: s.audioVoice,
    cloudProvider: s.cloudProvider,
    googleDriveClientId: s.googleDriveClientId,
    microsoftClientId: s.microsoftClientId,
    cloudLastBackupAt: s.cloudLastBackupAt,
    totalSpendUsd: s.totalSpendUsd,
    totalPromptTokens: s.totalPromptTokens,
    totalCompletionTokens: s.totalCompletionTokens,
  };
}

export async function buildBackupJson(): Promise<string> {
  const { threads, messages } = await storage.exportAll();
  return serializeBackup(buildSettingsSnapshot(), threads, messages);
}

function requireProvider(): CloudProvider {
  const provider = useStore.getState().cloudProvider;
  if (!provider) throw new Error("Choose Google Drive or OneDrive first.");
  return provider;
}

export function cloudConnected(): boolean {
  const provider = useStore.getState().cloudProvider;
  if (provider === "google") return googleIsConnected();
  if (provider === "onedrive") return oneDriveIsConnected();
  return false;
}

export async function cloudDisconnect() {
  const provider = useStore.getState().cloudProvider;
  if (provider === "google") await googleDisconnect();
  else if (provider === "onedrive") oneDriveDisconnect();
}

export async function backupToCloud(
  passphrase?: string,
): Promise<{ encrypted: boolean; at: string; provider: CloudProvider }> {
  const provider = requireProvider();
  const json = await buildBackupJson();
  const encrypted = !!passphrase;
  const payload = encrypted ? await encryptBackupText(json, passphrase as string) : json;

  if (provider === "google") {
    const token = await googleGetAccessToken(effectiveGoogleClientId());
    await googleUpload(token, payload);
  } else {
    const token = await getOneDriveAccessToken(effectiveMicrosoftClientId());
    await oneDriveUpload(token, payload);
  }

  const at = new Date().toISOString();
  useStore.getState().setCloudSettings({ cloudLastBackupAt: at });
  return { encrypted, at, provider };
}

export async function restoreFromCloud(passphrase?: string): Promise<{
  threads: number;
  messages: number;
  encrypted: boolean;
}> {
  const s = useStore.getState();
  const provider = requireProvider();

  let payload: string;
  if (provider === "google") {
    const token = await googleGetAccessToken(effectiveGoogleClientId());
    payload = await googleDownload(token);
  } else {
    const token = await getOneDriveAccessToken(effectiveMicrosoftClientId());
    payload = await oneDriveDownload(token);
  }

  const encrypted = isEncryptedBackup(payload);
  let json = payload;
  if (encrypted) {
    if (!passphrase) {
      throw new Error("This cloud backup is encrypted — enter its passphrase to restore it.");
    }
    json = await decryptBackupText(payload, passphrase);
  }

  const backup = parseBackup(json);
  await storage.importAll({ threads: backup.threads, messages: backup.messages });
  s.applyImportedSettings(backup.settings);
  await s.refreshThreads();
  const first = backup.threads[0];
  if (first) await s.selectThread(first.id);
  return { threads: backup.threads.length, messages: backup.messages.length, encrypted };
}
