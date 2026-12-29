import Dexie, { type Table } from "dexie";
import type { ChatMessage, Thread } from "../types";
import type { StorageAdapter } from "./StorageAdapter";

/**
 * IndexedDB adapter (Dexie).
 *
 * Schema notes:
 *  - `threads`:  ++id is the string id; indexed by updatedAt / pinned.
 *  - `messages`: indexed by threadId+createdAt so a thread loads in order.
 * Attachments (data URLs) and reasoning traces live on the message row.
 */
class TuffByokDb extends Dexie {
  threads!: Table<Thread, string>;
  messages!: Table<ChatMessage, string>;

  constructor() {
    super("tuffbyok");
    this.version(1).stores({
      threads: "id, updatedAt, pinned, createdAt",
      messages: "id, threadId, [threadId+createdAt], createdAt",
    });
  }
}

let db: TuffByokDb | null = null;
function getDb(): TuffByokDb {
  if (!db) db = new TuffByokDb();
  return db;
}

export const indexedDbAdapter: StorageAdapter = {
  async init() {
    await getDb().open();
  },
  async listThreads() {
    const threads = await getDb().threads.toArray();
    return threads.sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async getThread(id) {
    return getDb().threads.get(id);
  },
  async putThread(thread) {
    await getDb().threads.put(thread);
  },
  async deleteThread(id) {
    const d = getDb();
    await d.transaction("rw", d.threads, d.messages, async () => {
      await d.threads.delete(id);
      await d.messages.where("threadId").equals(id).delete();
    });
  },
  async listMessages(threadId) {
    return getDb().messages.where("threadId").equals(threadId).sortBy("createdAt");
  },
  async putMessage(message) {
    await getDb().messages.put(message);
  },
  async deleteMessage(id) {
    await getDb().messages.delete(id);
  },
  async deleteMessages(threadId) {
    await getDb().messages.where("threadId").equals(threadId).delete();
  },
  async searchMessages(query) {
    const q = query.toLowerCase();
    const all = await getDb().messages.toArray();
    return all.filter(
      (m) => m.content.toLowerCase().includes(q) || m.reasoning?.toLowerCase().includes(q),
    );
  },
  async exportAll() {
    const d = getDb();
    return { threads: await d.threads.toArray(), messages: await d.messages.toArray() };
  },
  async importAll(data) {
    const d = getDb();
    await d.transaction("rw", d.threads, d.messages, async () => {
      await d.threads.clear();
      await d.messages.clear();
      if (data.threads.length) await d.threads.bulkPut(data.threads);
      if (data.messages.length) await d.messages.bulkPut(data.messages);
    });
  },
  async wipe() {
    const d = getDb();
    await d.transaction("rw", d.threads, d.messages, async () => {
      await d.threads.clear();
      await d.messages.clear();
    });
  },
};

/** The active adapter. Swap this single reference to plug in a cloud backend. */
export const storage: StorageAdapter = indexedDbAdapter;
