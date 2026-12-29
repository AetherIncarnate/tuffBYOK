import type { ChatMessage, Thread } from "../types";

/**
 * StorageAdapter — the single seam between the UI and persistence.
 *
 * Today: IndexedDB (Dexie) for threads/messages.
 * Tomorrow: swap in a cloud adapter (REST/GraphQL sync) without touching
 * any component — they only talk to this interface (via the store).
 */
export interface StorageAdapter {
  init(): Promise<void>;
  listThreads(): Promise<Thread[]>;
  getThread(id: string): Promise<Thread | undefined>;
  putThread(thread: Thread): Promise<void>;
  deleteThread(id: string): Promise<void>;
  listMessages(threadId: string): Promise<ChatMessage[]>;
  putMessage(message: ChatMessage): Promise<void>;
  deleteMessage(id: string): Promise<void>;
  deleteMessages(threadId: string): Promise<void>;
  /** full-text-ish scan used by sidebar search */
  searchMessages(query: string): Promise<ChatMessage[]>;
  exportAll(): Promise<{ threads: Thread[]; messages: ChatMessage[] }>;
  importAll(data: { threads: Thread[]; messages: ChatMessage[] }): Promise<void>;
  wipe(): Promise<void>;
}
