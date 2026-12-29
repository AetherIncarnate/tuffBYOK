import type { ChatMessage, Thread } from "../types";

export interface BackupFile {
  app: "tuffbyok";
  version: 1;
  exportedAt: string;
  /** zustand-persisted settings slice (API keys included — treat file as secret) */
  settings: unknown;
  threads: Thread[];
  messages: ChatMessage[];
}

export function serializeBackup(
  settings: unknown,
  threads: Thread[],
  messages: ChatMessage[],
): string {
  const payload: BackupFile = {
    app: "tuffbyok",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    threads,
    messages,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackup(raw: string): BackupFile {
  const data = JSON.parse(raw) as BackupFile;
  if (data.app !== "tuffbyok" || !Array.isArray(data.threads) || !Array.isArray(data.messages)) {
    throw new Error("This file does not look like a TuffBYOK backup.");
  }
  return data;
}

export function downloadBackup(json: string) {
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tuffbyok-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
