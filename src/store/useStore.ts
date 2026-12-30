"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type {
  Attachment,
  ChatMessage,
  CustomEndpoint,
  ModelInfo,
  ModelErrorStat,
  Persona,
  ResolvedProvider,
  Thread,
} from "@/lib/types";
import { uid } from "@/lib/types";
import type { MessageError } from "@/lib/types";
import { storage } from "@/lib/storage/indexedDb";
import {
  VaultDeviceError,
  vaultUnlock as vaultDecrypt,
  vaultSetup as vaultEncryptSetup,
  vaultSetupDevice,
  vaultDeviceUnlock,
  vaultDeviceStorageAvailable,
  vaultDiscardBlob,
  vaultBlobKind,
  vaultHasKey,
  vaultLockKey,
  vaultIsLocked,
  vaultSecretsPresent,
  vaultWipeDeviceKey,
  createVaultStorage,
} from "@/lib/vault";
import type { VaultKind, VaultSecrets } from "@/lib/vault";
import { cleanAutoTitle } from "@/lib/title";
import {
  adapterFor,
  allProviderIds,
  customProviderId,
  getProviderDef,
  modelsForProvider,
  providerDisplayName,
  resolveProvider,
} from "@/lib/providers/registry";
import { classifyError, ProviderError } from "@/lib/errors";
import {
  isKeyFailureWorthy,
  noteKeyFailure,
  noteKeySuccess,
  swappedProviderKeys,
} from "@/lib/providers/keys";
import type { WireMessage } from "@/lib/providers/ProviderAdapter";
import type { ArtifactData } from "@/lib/artifacts";
import { mergeToolCalls } from "@/lib/toolcalls";
import { detectFamily, isFreeModel } from "@/lib/models/detect";
import {
  errorStatKey,
  sanitizeModelErrorStats,
  withModelError,
  withModelSuccess,
} from "@/lib/models/errorStats";
import { parseBackup } from "@/lib/storage/backup";
import { ensureRemotePricing, estimateCostUsd, formatUsd } from "@/lib/pricing";
import { sanitizeBudgetUsd } from "@/lib/budget";

// ─── Persisted settings (localStorage via zustand/persist) ───────────────────
export type CloudProvider = "google" | "onedrive";

export interface Settings {
  apiKeys: Record<string, string>;
  secondaryApiKeys: Record<string, string>;
  customEndpoints: CustomEndpoint[];
  proxyByProvider: Record<string, boolean>;
  activeProviderId: string;
  activeModelId: string;
  modelCache: Record<string, ModelInfo[]>;
  recentModels: Array<{ providerId: string; modelId: string }>;
  personas: Persona[];
  activePersonaId: string;
  theme: "dark" | "light";
  temperature: number;
  thinkingEnabled: boolean;
  webSearchEnabled: boolean;
  autoTitleEnabled: boolean;
  /** "passphrase" = recommended vault; "device" = passphrase-free key. */
  vaultMode: VaultKind;
  vaultPromptDismissed: boolean;
  hideUnconfiguredProviders: boolean;
  hideLocalProviders: boolean;
  hiddenProviderIds: string[];
  favoriteModels: Array<{ providerId: string; modelId: string }>;
  favoriteProviderIds: string[];
  modelErrorStats: Record<string, ModelErrorStat>;
  collapseThinkingWhenDone: boolean;
  audioReplies: boolean;
  audioVoice: string;
  /** Experimental cloud backup target; OAuth tokens are kept OUT of these
   *  persisted settings (module-level storage in src/lib/cloud). */
  cloudProvider: CloudProvider | null;
  googleDriveClientId: string;
  microsoftClientId: string;
  cloudLastBackupAt: string | null;
  /** Lifetime estimated-spend counters (see lib/pricing). */
  totalSpendUsd: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  /** Optional spend caps in USD (0 = off): soft warning + hard stop. */
  budgetWarnUsd: number;
  budgetHardUsd: number;
}

export const DEFAULT_PERSONAS: Persona[] = [
  { id: "default", name: "Default", systemPrompt: "" },
  {
    id: "coding",
    name: "Coding pair",
    systemPrompt:
      "You are a senior software engineer pair-programming with the user. Be precise, prefer complete runnable code, and call out edge cases briefly.",
  },
  {
    id: "concise",
    name: "Concise expert",
    systemPrompt:
      "Answer as briefly as the question allows. Lead with the answer; add detail only when asked.",
  },
  {
    id: "creative",
    name: "Creative writer",
    systemPrompt:
      "You are an imaginative writing partner. Match the user's tone, offer vivid options, and keep momentum.",
  },
];

const initialSettings: Settings = {
  apiKeys: {},
  secondaryApiKeys: {},
  customEndpoints: [],
  proxyByProvider: {},
  activeProviderId: "openrouter",
  activeModelId: "anthropic/claude-sonnet-4",
  modelCache: {},
  recentModels: [],
  personas: DEFAULT_PERSONAS,
  activePersonaId: "default",
  theme: "dark",
  temperature: 0.7,
  thinkingEnabled: true,
  webSearchEnabled: false,
  autoTitleEnabled: true,
  vaultMode: "device",
  vaultPromptDismissed: false,
  hideUnconfiguredProviders: false,
  hideLocalProviders: false,
  hiddenProviderIds: [],
  favoriteModels: [],
  favoriteProviderIds: [],
  modelErrorStats: {},
  collapseThinkingWhenDone: true,
  audioReplies: false,
  audioVoice: "alloy",
  cloudProvider: null,
  googleDriveClientId: "",
  microsoftClientId: "",
  cloudLastBackupAt: null,
  totalSpendUsd: 0,
  totalPromptTokens: 0,
  totalCompletionTokens: 0,
  budgetWarnUsd: 0,
  budgetHardUsd: 0,
};


const SURPRISE_PROMPTS: string[] = [
  "Explain quantum computing using only a cooking metaphor, in exactly five sentences.",
  "Invent a useless but delightful gadget and pitch it like a late-night TV ad.",
  "Write a haiku about a robot learning to dance, then explain why it is perfect.",
  "Give me a one-minute stand-up routine about AI assistants taking over the world politely.",
  "Design a tiny startup that rates sandwiches. Give me the name, tagline, and first feature.",
  "Teach me a magic trick I can do over video chat, step by step.",
  "What would a medieval knight write in a travel review of a modern airport?",
  "Create a 7-day itinerary for a trip to a city that does not exist, but make it feel real.",
  "Explain how GPS works as if I were a curious 12-year-old, with one analogy per paragraph.",
  "Write the opening paragraph of a noir novel set in a library after closing time.",
  "Give me three business ideas using only a bicycle and a smartphone, ranked by weirdness.",
  "Convert my plain to-do list into an epic quest log with levels and boss battles.",
  "Describe the moon landing to someone who has never heard of planes, rockets, or space.",
  "Invent a holiday celebrated only by programmers and describe its traditions.",
  "Summarize the plot of Hamlet as a sports commentary, quarter by quarter.",
  "What superpower would be worst under strict terms-and-conditions? Defend your pick.",
  "Write a product review for a toaster written by a group of very dramatic food critics.",
  "Plan a perfect slow Sunday with zero screens, hour by hour, but keep it interesting.",
  "Explain why the sky is blue, then explain it again using only words that start with S.",
  "Create a tiny choose-your-own-adventure story in exactly six choices.",
  "Give me a beginner-friendly workout I can do in a hotel room, no equipment.",
  "Describe what a day in the life of a houseplant looks like, hour by hour.",
];

function randomOf<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Sanitize rehydrated/imported settings. Persisted state from older app
 * versions (or hand-edited backups) may be missing fields or contain
 * malformed entries — e.g. model-cache rows without a string `id`, which
 * previously crashed the model picker on mount.
 */
function sanitizePersistedSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return { ...initialSettings };
  const r = raw as Partial<Settings>;
  const modelCache: Settings["modelCache"] = {};
  if (r.modelCache && typeof r.modelCache === "object") {
    for (const [k, v] of Object.entries(r.modelCache)) {
      if (Array.isArray(v)) {
        modelCache[k] = v.filter(
          (m) => !!m && typeof (m as ModelInfo).id === "string" && (m as ModelInfo).id.length > 0,
        );
      }
    }
  }
  return {
    apiKeys: r.apiKeys && typeof r.apiKeys === "object" ? r.apiKeys : {},
    secondaryApiKeys:
      r.secondaryApiKeys && typeof r.secondaryApiKeys === "object" && !Array.isArray(r.secondaryApiKeys)
        ? (r.secondaryApiKeys as Record<string, string>)
        : {},
    customEndpoints: Array.isArray(r.customEndpoints)
      ? r.customEndpoints.filter((e) => !!e && typeof e.baseUrl === "string")
      : [],
    proxyByProvider:
      r.proxyByProvider && typeof r.proxyByProvider === "object" ? r.proxyByProvider : {},
    activeProviderId:
      typeof r.activeProviderId === "string" ? r.activeProviderId : "openrouter",
    activeModelId:
      typeof r.activeModelId === "string" ? r.activeModelId : "anthropic/claude-sonnet-4",
    modelCache,
    recentModels: Array.isArray(r.recentModels)
      ? r.recentModels
          .filter(
            (x) =>
              !!x && typeof x.providerId === "string" && typeof x.modelId === "string",
          )
          .slice(0, 8)
      : [],
    personas:
      Array.isArray(r.personas) && r.personas.length > 0
        ? r.personas
            .filter((pp) => !!pp && typeof pp.id === "string" && typeof pp.name === "string")
            .map((pp) => ({
              id: pp.id,
              name: pp.name,
              systemPrompt: typeof pp.systemPrompt === "string" ? pp.systemPrompt : "",
            }))
        : DEFAULT_PERSONAS,
    activePersonaId: typeof r.activePersonaId === "string" ? r.activePersonaId : "default",
    theme: r.theme === "light" ? "light" : "dark",
    temperature: typeof r.temperature === "number" ? r.temperature : 0.7,
    thinkingEnabled: r.thinkingEnabled !== false,
    webSearchEnabled: r.webSearchEnabled === true,
    autoTitleEnabled: r.autoTitleEnabled !== false,
    vaultMode: r.vaultMode === "passphrase" ? "passphrase" : "device",
    vaultPromptDismissed: r.vaultPromptDismissed === true,
    hideUnconfiguredProviders: r.hideUnconfiguredProviders === true,
    hideLocalProviders: r.hideLocalProviders === true,
    hiddenProviderIds: Array.isArray(r.hiddenProviderIds)
      ? r.hiddenProviderIds.filter((x): x is string => typeof x === "string")
      : [],
    favoriteModels: Array.isArray(r.favoriteModels)
      ? r.favoriteModels
          .filter(
            (x) => !!x && typeof x.providerId === "string" && typeof x.modelId === "string",
          )
          .slice(0, 200)
      : [],
    favoriteProviderIds: Array.isArray(r.favoriteProviderIds)
      ? r.favoriteProviderIds
          .filter((x): x is string => typeof x === "string")
          .slice(0, 100)
      : [],
    modelErrorStats: sanitizeModelErrorStats(r.modelErrorStats),
    collapseThinkingWhenDone: r.collapseThinkingWhenDone !== false,
    audioReplies: !!r.audioReplies,
    audioVoice: typeof r.audioVoice === "string" ? r.audioVoice : "alloy",
    cloudProvider:
      r.cloudProvider === "google" || r.cloudProvider === "onedrive" ? r.cloudProvider : null,
    googleDriveClientId: typeof r.googleDriveClientId === "string" ? r.googleDriveClientId : "",
    microsoftClientId: typeof r.microsoftClientId === "string" ? r.microsoftClientId : "",
    cloudLastBackupAt: typeof r.cloudLastBackupAt === "string" ? r.cloudLastBackupAt : null,
    totalSpendUsd:
      typeof r.totalSpendUsd === "number" && Number.isFinite(r.totalSpendUsd) && r.totalSpendUsd >= 0
        ? r.totalSpendUsd
        : 0,
    totalPromptTokens:
      typeof r.totalPromptTokens === "number" &&
      Number.isFinite(r.totalPromptTokens) &&
      r.totalPromptTokens >= 0
        ? Math.round(r.totalPromptTokens)
        : 0,
    totalCompletionTokens:
      typeof r.totalCompletionTokens === "number" &&
      Number.isFinite(r.totalCompletionTokens) &&
      r.totalCompletionTokens >= 0
        ? Math.round(r.totalCompletionTokens)
        : 0,
    budgetWarnUsd: sanitizeBudgetUsd(r.budgetWarnUsd),
    budgetHardUsd: sanitizeBudgetUsd(r.budgetHardUsd),
  };
}

// ─── Runtime state (not persisted) ───────────────────────────────────────────
let abortController: AbortController | null = null;

interface Runtime {
  booted: boolean;
  threads: Thread[];
  activeThreadId: string | null;
  messages: ChatMessage[];
  streamingMessageId: string | null;
  sidebarOpen: boolean;
  settingsOpen: boolean;
  settingsTab: string;
  modelPickerOpen: boolean;
  searchThreadIds: string[] | null;
  artifact: ArtifactData | null;
  failoverNotice: string | null;
  // Encrypted-vault lifecycle (never persisted): seeded from vault.ts
  // rehydration state via onRehydrateStorage.
  /** No secrets in memory (locked passphrase vault, or an unopenable blob). */
  vaultLocked: boolean;
  /** Blocking unlock gate: a passphrase vault that hasn't been opened. */
  vaultNeedsPassphrase: boolean;
  /** Passphrase encryption is available but not switched on. */
  vaultNeedsSetup: boolean;
  vaultSetupDismissed: boolean;
  /** Device-key ciphertext whose key no longer exists on this device. */
  vaultDeviceKeyMissing: boolean;
  /** The at-rest state has been settled (post-boot). */
  vaultReady: boolean;
}

interface Actions {
  boot(): Promise<void>;
  // threads
  newThread(): Promise<string>;
  selectThread(id: string): Promise<void>;
  deleteThread(id: string): Promise<void>;
  togglePin(id: string): Promise<void>;
  renameThread(id: string, title: string): Promise<void>;
  runSearch(q: string): Promise<void>;
  // chat
  send(content: string, attachments?: Attachment[]): Promise<void>;
  stop(): void;
  regenerate(): Promise<void>;
  surpriseMe(): Promise<void>;
  deleteEmptyThreads(): Promise<number>;
  retryMessage(messageId: string): Promise<void>;
  editAndBranch(messageId: string, newContent: string): Promise<void>;
  deleteMessage(messageId: string): Promise<void>;
  // ui
  setSidebarOpen(v: boolean): void;
  setSettingsOpen(v: boolean, tab?: string): void;
  setModelPickerOpen(v: boolean): void;
  setArtifact(a: ArtifactData | null): void;
  setFailoverNotice(n: string | null): void;
  setBudget(warnUsd: number, hardUsd: number): void;
  // settings
  setApiKey(providerId: string, key: string): void;
  setActiveModel(providerId: string, modelId: string): void;
  setProxy(providerId: string, v: boolean): void;
  upsertCustomEndpoint(ep: CustomEndpoint): void;
  deleteCustomEndpoint(id: string): void;
  setTheme(t: "dark" | "light"): void;
  setTemperature(n: number): void;
  setThinkingEnabled(v: boolean): void;
  setWebSearchEnabled(v: boolean): void;
  setHideUnconfiguredProviders(v: boolean): void;
  setHideLocalProviders(v: boolean): void;
  toggleProviderHidden(providerId: string): void;
  toggleFavoriteModel(providerId: string, modelId: string): void;
  toggleFavoriteProvider(providerId: string): void;
  setSecondaryApiKey(providerId: string, value: string): void;
  recordModelError(providerId: string, modelId: string, title: string): void;
  recordModelSuccess(providerId: string, modelId: string): void;
  setCollapseThinking(v: boolean): void;
  setAudioReplies(v: boolean): void;
  setAutoTitleEnabled(v: boolean): void;
  setupVault(passphrase: string): Promise<void>;
  switchToDeviceEncryption(): Promise<boolean>;
  unlockVault(passphrase: string): Promise<boolean>;
  lockVault(): void;
  setVaultSetupDismissed(v: boolean): void;
  setAudioVoice(v: string): void;
  setCloudSettings(
    patch: Partial<Pick<Settings, "cloudProvider" | "googleDriveClientId" | "microsoftClientId" | "cloudLastBackupAt">>,
  ): void;
  resetSpend(): void;
  setActivePersona(id: string): void;
  upsertPersona(p: Persona): void;
  deletePersona(id: string): void;
  fetchModels(providerId: string): Promise<ModelInfo[]>;
  pushRecent(providerId: string, modelId: string): void;
  applyImportedSettings(s: unknown): void;
  wipeAll(): Promise<void>;
  refreshThreads(): Promise<void>;
}

export type Store = Settings & Runtime & Actions;

let failoverSeq = 0;

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...initialSettings,
      booted: false,
      threads: [],
      activeThreadId: null,
      messages: [],
      streamingMessageId: null,
      sidebarOpen: true,
      settingsOpen: false,
      settingsTab: "providers",
      modelPickerOpen: false,
      searchThreadIds: null,
      artifact: null,
      failoverNotice: null,
      vaultLocked: false,
      vaultNeedsPassphrase: false,
      vaultNeedsSetup: false,
      vaultSetupDismissed: false,
      vaultDeviceKeyMissing: false,
      vaultReady: false,

      async boot() {
        // Before anything can read a key: open the device vault, or raise the
        // lock gate, or wrap legacy plaintext secrets.
        await ensureVaultReady();
        ensureRemotePricing(); // lazy models.dev pricing index; never blocks boot
        let threads: Thread[] = [];
        try {
          await storage.init();
          threads = await storage.listThreads();
        } catch {
          // IndexedDB unavailable (private mode, quota, old browser) —
          // still boot into the empty state instead of hanging forever.
          threads = [];
        }
        set({ threads, booted: true });
        if (threads[0]) {
          try {
            await get().selectThread(threads[0].id);
          } catch {
            /* a corrupt thread row must not brick startup */
          }
        }
      },

      async refreshThreads() {
        set({ threads: await storage.listThreads() });
      },

      async newThread() {
        const s = get();
        // Reuse the current thread if it's still empty (avoids ⌘K litter)
        if (s.activeThreadId && s.messages.length === 0) {
          const existing = await storage.getThread(s.activeThreadId);
          if (existing) return existing.id;
        }
        const persona = s.personas.find((p) => p.id === s.activePersonaId);
        const thread: Thread = {
          id: uid(),
          title: "New chat",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          pinned: false,
          providerId: s.activeProviderId,
          modelId: s.activeModelId,
          systemPrompt: persona?.systemPrompt ?? "",
          personaId: s.activePersonaId,
        };
        await storage.putThread(thread);
        set({
          activeThreadId: thread.id,
          messages: [],
          searchThreadIds: null,
        });
        await get().refreshThreads();
        return thread.id;
      },

      async selectThread(id) {
        const thread = await storage.getThread(id);
        if (!thread) return;
        const messages = await storage.listMessages(id);
        set({
          activeThreadId: id,
          messages,
          activeProviderId: thread.providerId,
          activeModelId: thread.modelId,
        });
      },

      async deleteThread(id) {
        await storage.deleteThread(id);
        const s = get();
        if (s.activeThreadId === id) {
          set({ activeThreadId: null, messages: [] });
        }
        await s.refreshThreads();
      },

      async togglePin(id) {
        const thread = await storage.getThread(id);
        if (!thread) return;
        await storage.putThread({ ...thread, pinned: !thread.pinned });
        await get().refreshThreads();
      },

      async renameThread(id, title) {
        const thread = await storage.getThread(id);
        if (!thread) return;
        const clean = title.trim();
        await storage.putThread({ ...thread, title: clean || "Untitled chat", titleAuto: false });
        await get().refreshThreads();
      },

      async runSearch(q) {
        if (!q.trim()) {
          set({ searchThreadIds: null });
          return;
        }
        const hits = await storage.searchMessages(q.trim());
        const ids = new Set(hits.map((h) => h.threadId));
        // also match titles
        for (const t of get().threads) {
          if (t.title.toLowerCase().includes(q.toLowerCase())) ids.add(t.id);
        }
        set({ searchThreadIds: Array.from(ids) });
      },

      async send(content, attachments) {
        const s = get();
        let threadId = s.activeThreadId;
        if (!threadId) threadId = await s.newThread();

        const thread = await storage.getThread(threadId);
        if (!thread) return;
        // Keep thread pinned to the currently-selected model/router
        const syncedThread: Thread = {
          ...thread,
          providerId: s.activeProviderId,
          modelId: s.activeModelId,
        };

        const userMsg: ChatMessage = {
          id: uid(),
          threadId,
          role: "user",
          content,
          createdAt: Date.now(),
          attachments,
        };
        const assistantMsg: ChatMessage = {
          id: uid(),
          threadId,
          role: "assistant",
          content: "",
          reasoning: "",
          createdAt: Date.now() + 1,
          modelId: s.activeModelId,
          providerId: s.activeProviderId,
        };

        const isFirst = s.messages.length === 0;
        if (isFirst) {
          syncedThread.title =
            content.trim().slice(0, 60) || attachments?.[0]?.name || "New chat";
          syncedThread.titleAuto = true;
        }
        syncedThread.updatedAt = Date.now();
        await storage.putThread(syncedThread);
        await storage.putMessage(userMsg);
        await storage.putMessage(assistantMsg);
        set({
          messages: [...get().messages, userMsg, assistantMsg],
          streamingMessageId: assistantMsg.id,
        });
        await get().refreshThreads();
        await streamInto(threadId, assistantMsg.id);
      },

      stop() {
        abortController?.abort();
      },

      async surpriseMe() {
        const s = get();
        if (s.streamingMessageId) return;
        const keyReady = (pid: string): boolean => {
          if (pid.startsWith("custom:")) {
            const ep = s.customEndpoints.find((e) => e.id === pid.slice(7));
            return !!ep && (!!ep.apiKey || !!ep.baseUrl);
          }
          const def = getProviderDef(pid);
          return !def?.requiresKey || !!s.apiKeys[pid];
        };
        const candidates: Array<{ providerId: string; modelId: string }> = [];
        for (const pid of allProviderIds(s)) {
          for (const model of modelsForProvider(pid, s.modelCache)) {
            if (isFreeModel(model)) candidates.push({ providerId: pid, modelId: model.id });
          }
        }
        const ready = candidates.filter((c) => keyReady(c.providerId));
        const pool = ready.length ? ready : candidates;
        let pick: { providerId: string; modelId: string } | undefined;
        if (pool.length) {
          pick = randomOf(pool);
        } else {
          // Fallback: any default model of the active provider
          const fb = modelsForProvider(s.activeProviderId, s.modelCache)[0];
          if (!fb) {
            s.setSettingsOpen(true, "providers");
            return;
          }
          pick = { providerId: s.activeProviderId, modelId: fb.id };
        }
        set({ activeProviderId: pick.providerId, activeModelId: pick.modelId });
        s.pushRecent(pick.providerId, pick.modelId);
        await get().send(randomOf(SURPRISE_PROMPTS));
      },

      async deleteEmptyThreads() {
        const all = await storage.listThreads();
        let deleted = 0;
        for (const t of all) {
          const msgs = await storage.listMessages(t.id);
          if (msgs.length === 0) {
            await storage.deleteThread(t.id);
            deleted++;
            if (get().activeThreadId === t.id) {
              set({ activeThreadId: null, messages: [] });
            }
          }
        }
        if (deleted) await get().refreshThreads();
        return deleted;
      },

      async regenerate() {
        const s = get();
        const msgs = s.messages;
        // drop trailing assistant/error messages
        let idx = msgs.length - 1;
        while (idx >= 0 && msgs[idx].role === "assistant") idx--;
        if (idx < 0 || msgs[idx].role !== "user") return;
        const kept = msgs.slice(0, idx + 1);
        for (const removed of msgs.slice(idx + 1)) {
          await storage.deleteMessage(removed.id);
        }
        const assistantMsg: ChatMessage = {
          id: uid(),
          threadId: kept[kept.length - 1].threadId,
          role: "assistant",
          content: "",
          reasoning: "",
          createdAt: Date.now(),
          modelId: s.activeModelId,
          providerId: s.activeProviderId,
        };
        await storage.putMessage(assistantMsg);
        set({ messages: [...kept, assistantMsg], streamingMessageId: assistantMsg.id });
        await streamInto(assistantMsg.threadId, assistantMsg.id);
      },

      async retryMessage(messageId) {
        const s = get();
        const idx = s.messages.findIndex((m) => m.id === messageId);
        if (idx === -1) return;
        const kept = s.messages.slice(0, idx);
        for (const removed of s.messages.slice(idx)) {
          await storage.deleteMessage(removed.id);
        }
        const assistantMsg: ChatMessage = {
          id: uid(),
          threadId: kept[kept.length - 1]?.threadId ?? s.activeThreadId!,
          role: "assistant",
          content: "",
          reasoning: "",
          createdAt: Date.now(),
          modelId: s.activeModelId,
          providerId: s.activeProviderId,
        };
        await storage.putMessage(assistantMsg);
        set({ messages: [...kept, assistantMsg], streamingMessageId: assistantMsg.id });
        await streamInto(assistantMsg.threadId, assistantMsg.id);
      },

      async editAndBranch(messageId, newContent) {
        const s = get();
        const idx = s.messages.findIndex((m) => m.id === messageId);
        if (idx === -1 || !s.activeThreadId) return;
        const source = await storage.getThread(s.activeThreadId);
        if (!source) return;

        const branch: Thread = {
          ...source,
          id: uid(),
          title: `${source.title} (branch)`,
          titleAuto: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          branchedFrom: undefined,
        } as Thread;
        await storage.putThread(branch);

        const copied = s.messages.slice(0, idx).map((m) => ({ ...m, threadId: branch.id }));
        const edited: ChatMessage = {
          ...s.messages[idx],
          id: uid(),
          threadId: branch.id,
          content: newContent,
          createdAt: Date.now(),
          branchedFromThreadId: source.id,
        };
        for (const cm of copied) await storage.putMessage(cm);
        await storage.putMessage(edited);

        set({ activeThreadId: branch.id, messages: [...copied, edited] });
        await get().refreshThreads();

        const assistantMsg: ChatMessage = {
          id: uid(),
          threadId: branch.id,
          role: "assistant",
          content: "",
          reasoning: "",
          createdAt: Date.now() + 1,
          modelId: s.activeModelId,
          providerId: s.activeProviderId,
        };
        await storage.putMessage(assistantMsg);
        set({
          messages: [...copied, edited, assistantMsg],
          streamingMessageId: assistantMsg.id,
        });
        await streamInto(branch.id, assistantMsg.id);
      },

      async deleteMessage(messageId) {
        await storage.deleteMessage(messageId);
        set({ messages: get().messages.filter((m) => m.id !== messageId) });
      },

      setSidebarOpen(v) {
        set({ sidebarOpen: v });
      },
      setSettingsOpen(v, tab) {
        set({ settingsOpen: v, ...(tab ? { settingsTab: tab } : {}) });
      },
      setModelPickerOpen(v) {
        set({ modelPickerOpen: v });
      },
      setArtifact(artifact) {
        set({ artifact });
      },
      setFailoverNotice(n) {
        const seq = ++failoverSeq;
        set({ failoverNotice: n });
        if (n) {
          window.setTimeout(() => {
            if (seq === failoverSeq) set({ failoverNotice: null });
          }, 9000);
        }
      },
      setBudget(warnUsd, hardUsd) {
        set({
          budgetWarnUsd: sanitizeBudgetUsd(warnUsd),
          budgetHardUsd: sanitizeBudgetUsd(hardUsd),
        });
      },

      setApiKey(providerId, key) {
        set({ apiKeys: { ...get().apiKeys, [providerId]: key } });
      },
      setActiveModel(providerId, modelId) {
        set({ activeProviderId: providerId, activeModelId: modelId });
      },
      setProxy(providerId, v) {
        set({ proxyByProvider: { ...get().proxyByProvider, [providerId]: v } });
      },
      upsertCustomEndpoint(ep) {
        const list = get().customEndpoints;
        const exists = list.some((e) => e.id === ep.id);
        set({
          customEndpoints: exists
            ? list.map((e) => (e.id === ep.id ? ep : e))
            : [...list, ep],
        });
      },
      deleteCustomEndpoint(id) {
        set({ customEndpoints: get().customEndpoints.filter((e) => e.id !== id) });
      },
      setTheme(t) {
        set({ theme: t });
      },
      setCloudSettings(patch) {
        set(patch);
      },
      resetSpend() {
        set({ totalSpendUsd: 0, totalPromptTokens: 0, totalCompletionTokens: 0 });
      },
      setTemperature(n) {
        set({ temperature: n });
      },
      setThinkingEnabled(v) {
        set({ thinkingEnabled: v });
      },
      setWebSearchEnabled(v) {
        set({ webSearchEnabled: v });
      },
      setHideUnconfiguredProviders(v) {
        set({ hideUnconfiguredProviders: v });
      },
      setHideLocalProviders(v) {
        set({ hideLocalProviders: v });
      },
      toggleProviderHidden(providerId) {
        set((s) => ({
          hiddenProviderIds: s.hiddenProviderIds.includes(providerId)
            ? s.hiddenProviderIds.filter((x) => x !== providerId)
            : [...s.hiddenProviderIds, providerId],
        }));
      },
      toggleFavoriteModel(providerId, modelId) {
        set((s) => {
          const exists = s.favoriteModels.some(
            (f) => f.providerId === providerId && f.modelId === modelId,
          );
          return {
            favoriteModels: exists
              ? s.favoriteModels.filter(
                  (f) => !(f.providerId === providerId && f.modelId === modelId),
                )
              : [{ providerId, modelId }, ...s.favoriteModels].slice(0, 200),
          };
        });
      },
      toggleFavoriteProvider(providerId) {
        set((s) => ({
          favoriteProviderIds: s.favoriteProviderIds.includes(providerId)
            ? s.favoriteProviderIds.filter((x) => x !== providerId)
            : [...s.favoriteProviderIds, providerId],
        }));
      },
      setSecondaryApiKey(providerId, value) {
        set((s) => {
          const secondaryApiKeys = { ...s.secondaryApiKeys };
          if (value.trim()) secondaryApiKeys[providerId] = value;
          else delete secondaryApiKeys[providerId];
          return { secondaryApiKeys };
        });
      },
      recordModelError(providerId, modelId, title) {
        set((s) => ({
          modelErrorStats: withModelError(
            s.modelErrorStats,
            errorStatKey(providerId, modelId),
            title,
          ),
        }));
      },
      recordModelSuccess(providerId, modelId) {
        set((s) => ({
          modelErrorStats: withModelSuccess(
            s.modelErrorStats,
            errorStatKey(providerId, modelId),
          ),
        }));
      },
      setCollapseThinking(v) {
        set({ collapseThinkingWhenDone: v });
      },
      setAudioReplies(v) {
        set({ audioReplies: v });
      },
      setAutoTitleEnabled(v) {
        set({ autoTitleEnabled: v });
      },
      async setupVault(passphrase) {
        await vaultEncryptSetup(secretsOf(get()), passphrase);
        set({
          vaultMode: "passphrase",
          vaultNeedsSetup: false,
          vaultNeedsPassphrase: false,
          vaultLocked: false,
          vaultDeviceKeyMissing: false,
          vaultSetupDismissed: false,
          vaultPromptDismissed: false,
          vaultReady: true,
        });
        // Force a persist cycle so the new ciphertext lands immediately.
        set({ theme: get().theme });
      },
      async switchToDeviceEncryption() {
        // Re-wrap the same secrets with the device key. Only possible while
        // they are in memory, i.e. never from behind the lock screen.
        if (get().vaultNeedsPassphrase) return false;
        try {
          await vaultSetupDevice(secretsOf(get()));
          set({
            vaultMode: "device",
            vaultNeedsSetup: true,
            vaultNeedsPassphrase: false,
            vaultLocked: false,
            vaultDeviceKeyMissing: false,
            // They just chose this explicitly — don't re-pitch the passphrase.
            vaultSetupDismissed: true,
            vaultPromptDismissed: true,
            vaultReady: true,
          });
          set({ theme: get().theme });
          return true;
        } catch {
          return false;
        }
      },
      async unlockVault(passphrase) {
        try {
          const secrets = await vaultDecrypt(passphrase);
          mergeVaultSecrets(secrets);
          set({
            vaultLocked: false,
            vaultNeedsPassphrase: false,
            vaultNeedsSetup: false,
            vaultReady: true,
          });
          return true;
        } catch {
          return false;
        }
      },
      lockVault() {
        // Device-key vaults re-open themselves, so locking one is theatre.
        if (vaultBlobKind() !== "passphrase") return;
        vaultLockKey();
        set({
          vaultLocked: true,
          vaultNeedsPassphrase: true,
          apiKeys: {},
          secondaryApiKeys: {},
          customEndpoints: [],
        });
      },
      setVaultSetupDismissed(v) {
        set({ vaultSetupDismissed: v, vaultPromptDismissed: v });
      },
      setAudioVoice(v) {
        set({ audioVoice: v });
      },
      setActivePersona(id) {
        set({ activePersonaId: id });
      },
      upsertPersona(p) {
        const list = get().personas;
        set({
          personas: list.some((x) => x.id === p.id)
            ? list.map((x) => (x.id === p.id ? p : x))
            : [...list, p],
        });
      },
      deletePersona(id) {
        if (id === "default") return;
        set({
          personas: get().personas.filter((p) => p.id !== id),
          ...(get().activePersonaId === id ? { activePersonaId: "default" } : {}),
        });
      },

      pushRecent(providerId, modelId) {
        const rest = get().recentModels.filter(
          (r) => !(r.providerId === providerId && r.modelId === modelId),
        );
        set({ recentModels: [{ providerId, modelId }, ...rest].slice(0, 8) });
      },

      async fetchModels(providerId) {
        const s = get();
        const provider = resolveProvider(providerId, s);
        if (!provider) throw new Error("Unknown provider");
        let models: ModelInfo[];
        try {
          models = await adapterFor(provider).fetchModels(provider);
          if (typeof provider.apiKeyIndex === "number") {
            noteKeySuccess(provider.id, provider.apiKeyIndex);
          }
        } catch (e) {
          const rotated = swappedProviderKeys(provider);
          if (!rotated || !isKeyFailureWorthy(e)) throw e;
          noteKeyFailure(provider.id, provider.apiKeyIndex ?? 0);
          models = await adapterFor(rotated).fetchModels(rotated);
          if (typeof rotated.apiKeyIndex === "number") {
            noteKeySuccess(rotated.id, rotated.apiKeyIndex);
          }
          get().setFailoverNotice(
            `Primary key failed for ${provider.name} — switched to your backup key.`,
          );
        }
        set({ modelCache: { ...get().modelCache, [providerId]: models } });
        return models;
      },

      applyImportedSettings(raw) {
        if (!raw || typeof raw !== "object") return;
        const r = raw as Partial<Settings>;
        set({
          apiKeys: r.apiKeys ?? {},
          secondaryApiKeys: r.secondaryApiKeys ?? {},
          customEndpoints: r.customEndpoints ?? [],
          proxyByProvider: r.proxyByProvider ?? {},
          activeProviderId: r.activeProviderId ?? "openrouter",
          activeModelId: r.activeModelId ?? "anthropic/claude-sonnet-4",
          modelCache: r.modelCache ?? {},
          recentModels: r.recentModels ?? [],
          personas: r.personas?.length ? r.personas : DEFAULT_PERSONAS,
          activePersonaId: r.activePersonaId ?? "default",
          theme: r.theme ?? "dark",
          temperature: r.temperature ?? 0.7,
          thinkingEnabled: r.thinkingEnabled ?? true,
          webSearchEnabled: r.webSearchEnabled ?? false,
          autoTitleEnabled: r.autoTitleEnabled ?? get().autoTitleEnabled,
          hideUnconfiguredProviders: r.hideUnconfiguredProviders ?? false,
          hideLocalProviders: r.hideLocalProviders ?? false,
          hiddenProviderIds: r.hiddenProviderIds ?? [],
          favoriteModels: r.favoriteModels ?? [],
          favoriteProviderIds: r.favoriteProviderIds ?? [],
          modelErrorStats: sanitizeModelErrorStats(r.modelErrorStats),
          collapseThinkingWhenDone: r.collapseThinkingWhenDone ?? true,
          audioReplies: r.audioReplies ?? false,
          audioVoice: r.audioVoice ?? "alloy",
          cloudProvider:
            r.cloudProvider === "google" || r.cloudProvider === "onedrive"
              ? r.cloudProvider
              : get().cloudProvider,
          googleDriveClientId:
            typeof r.googleDriveClientId === "string"
              ? r.googleDriveClientId
              : get().googleDriveClientId,
          microsoftClientId:
            typeof r.microsoftClientId === "string"
              ? r.microsoftClientId
              : get().microsoftClientId,
          cloudLastBackupAt:
            typeof r.cloudLastBackupAt === "string" ? r.cloudLastBackupAt : get().cloudLastBackupAt,
          totalSpendUsd:
            typeof r.totalSpendUsd === "number" &&
            Number.isFinite(r.totalSpendUsd) &&
            r.totalSpendUsd >= 0
              ? r.totalSpendUsd
              : get().totalSpendUsd,
          totalPromptTokens:
            typeof r.totalPromptTokens === "number" &&
            Number.isFinite(r.totalPromptTokens) &&
            r.totalPromptTokens >= 0
              ? Math.round(r.totalPromptTokens)
              : get().totalPromptTokens,
          totalCompletionTokens:
            typeof r.totalCompletionTokens === "number" &&
            Number.isFinite(r.totalCompletionTokens) &&
            r.totalCompletionTokens >= 0
              ? Math.round(r.totalCompletionTokens)
              : get().totalCompletionTokens,
          budgetWarnUsd: sanitizeBudgetUsd(r.budgetWarnUsd),
          budgetHardUsd: sanitizeBudgetUsd(r.budgetHardUsd),
        });
      },

      async wipeAll() {
        abortController?.abort();
        await storage.wipe();
        // Destroy the vault with the data: the key, and the ciphertext that
        // would otherwise resurrect the old secrets on the next unlock.
        await vaultWipeDeviceKey();
        vaultDiscardBlob();
        set({
          vaultLocked: false,
          vaultNeedsPassphrase: false,
          vaultNeedsSetup: true,
          vaultDeviceKeyMissing: false,
          vaultReady: true,
        });
        set({
          ...initialSettings,
          threads: [],
          activeThreadId: null,
          messages: [],
          streamingMessageId: null,
          searchThreadIds: null,
        });
      },
    }),
    {
      name: "tuffbyok-settings",
      version: 2,
      storage: createJSONStorage(() => createVaultStorage()),
      onRehydrateStorage: () => () => {
        // vault.ts getItem has already parsed storage: surface the blob state
        // now so the lock gate can paint before boot() settles the rest.
        try {
          const kind = vaultBlobKind();
          useStore.setState({
            vaultLocked: vaultIsLocked(),
            vaultNeedsPassphrase: kind === "passphrase" && vaultIsLocked(),
            vaultNeedsSetup: kind !== "passphrase",
          });
        } catch {
          /* store not ready yet */
        }
      },
      migrate: (persisted) => sanitizePersistedSettings(persisted),
      partialize: (state): Settings => ({
        apiKeys: state.apiKeys,
        secondaryApiKeys: state.secondaryApiKeys,
        customEndpoints: state.customEndpoints,
        proxyByProvider: state.proxyByProvider,
        activeProviderId: state.activeProviderId,
        activeModelId: state.activeModelId,
        modelCache: state.modelCache,
        recentModels: state.recentModels,
        personas: state.personas,
        activePersonaId: state.activePersonaId,
        theme: state.theme,
        temperature: state.temperature,
        thinkingEnabled: state.thinkingEnabled,
        webSearchEnabled: state.webSearchEnabled,
        autoTitleEnabled: state.autoTitleEnabled,
        vaultMode: state.vaultMode,
        vaultPromptDismissed: state.vaultPromptDismissed,
        hideUnconfiguredProviders: state.hideUnconfiguredProviders,
        hideLocalProviders: state.hideLocalProviders,
        hiddenProviderIds: state.hiddenProviderIds,
        favoriteModels: state.favoriteModels,
        favoriteProviderIds: state.favoriteProviderIds,
        modelErrorStats: state.modelErrorStats,
        collapseThinkingWhenDone: state.collapseThinkingWhenDone,
        audioReplies: state.audioReplies,
        audioVoice: state.audioVoice,
        cloudProvider: state.cloudProvider,
        googleDriveClientId: state.googleDriveClientId,
        microsoftClientId: state.microsoftClientId,
        cloudLastBackupAt: state.cloudLastBackupAt,
        totalSpendUsd: state.totalSpendUsd,
        budgetWarnUsd: state.budgetWarnUsd,
        budgetHardUsd: state.budgetHardUsd,
        totalPromptTokens: state.totalPromptTokens,
        totalCompletionTokens: state.totalCompletionTokens,
      }),
    },
  ),
);

// ─── Key vault lifecycle ─────────────────────────────────────────────────────

function secretsOf(
  s: Pick<Settings, "apiKeys" | "secondaryApiKeys" | "customEndpoints">,
): VaultSecrets {
  return {
    apiKeys: s.apiKeys,
    secondaryApiKeys: s.secondaryApiKeys,
    customEndpoints: s.customEndpoints,
  };
}

function mergeVaultSecrets(secrets: VaultSecrets): void {
  const s = useStore.getState();
  useStore.setState({
    apiKeys: { ...secrets.apiKeys, ...s.apiKeys },
    secondaryApiKeys: { ...secrets.secondaryApiKeys, ...s.secondaryApiKeys },
    customEndpoints: (secrets.customEndpoints?.length
      ? secrets.customEndpoints
      : s.customEndpoints) as typeof s.customEndpoints,
  });
}

/**
 * Settle the at-rest state of the secrets before anything reads a key:
 * passphrase blob → ask the user; device blob → open it silently; no blob →
 * wrap whatever is in storage with a device key so nothing stays plaintext.
 */
async function ensureVaultReady(): Promise<void> {
  try {
    const kind = vaultBlobKind();
    if (kind === "passphrase") {
      useStore.setState({
        vaultMode: "passphrase",
        vaultLocked: true,
        vaultNeedsPassphrase: true,
        vaultNeedsSetup: false,
        vaultReady: true,
      });
      return;
    }
    if (kind === "device") {
      try {
        mergeVaultSecrets(await vaultDeviceUnlock());
        useStore.setState({
          vaultMode: "device",
          vaultLocked: false,
          vaultNeedsPassphrase: false,
          vaultNeedsSetup: true,
          vaultDeviceKeyMissing: false,
          vaultReady: true,
        });
      } catch (e) {
        // "missing" means the key itself is gone, so this ciphertext can
        // never be read again — drop it so new keys can be saved. Anything
        // else (IndexedDB blocked) is transient: keep the blob untouched.
        const dead = e instanceof VaultDeviceError && e.reason === "missing";
        if (dead) vaultDiscardBlob();
        useStore.setState({
          vaultMode: "device",
          vaultLocked: !dead,
          vaultNeedsPassphrase: false,
          vaultNeedsSetup: true,
          vaultDeviceKeyMissing: true,
          vaultReady: true,
        });
      }
      return;
    }
    await ensureDeviceVault();
    useStore.setState({
      vaultLocked: false,
      vaultNeedsPassphrase: false,
      vaultNeedsSetup: vaultBlobKind() !== "passphrase",
      vaultReady: true,
    });
  } catch {
    useStore.setState({ vaultReady: true });
  }
}

/**
 * Baseline protection: with no passphrase chosen, secrets are wrapped with a
 * random device key (generated on demand, kept in IndexedDB). Reversible
 * without the user, so there is no lock screen — but storage never holds
 * readable keys.
 */
async function ensureDeviceVault(): Promise<void> {
  try {
    const s = useStore.getState();
    if (s.vaultMode === "passphrase" || vaultBlobKind() === "passphrase") return;
    if (vaultHasKey()) return; // already encrypting on every write
    if (vaultIsLocked()) return; // a device blob we couldn't open — leave it
    if (!vaultDeviceStorageAvailable()) return; // no WebCrypto/IndexedDB here
    const secrets = secretsOf(s);
    if (!vaultSecretsPresent(secrets)) return; // nothing worth encrypting yet
    await vaultSetupDevice(secrets);
    useStore.setState({ vaultMode: "device", vaultLocked: false, vaultDeviceKeyMissing: false });
    // Touch state so persist rewrites storage as ciphertext right away.
    useStore.setState({ theme: useStore.getState().theme });
  } catch {
    /* keep whatever protection is already in place */
  }
}

// A key pasted mid-session must not sit in plaintext until the next reload.
let lastApiKeys: unknown;
let lastSecondaryKeys: unknown;
let lastEndpoints: unknown;
useStore.subscribe((s) => {
  if (
    s.apiKeys === lastApiKeys &&
    s.secondaryApiKeys === lastSecondaryKeys &&
    s.customEndpoints === lastEndpoints
  ) {
    return;
  }
  lastApiKeys = s.apiKeys;
  lastSecondaryKeys = s.secondaryApiKeys;
  lastEndpoints = s.customEndpoints;
  void ensureDeviceVault();
});

// ─── Streaming engine ────────────────────────────────────────────────────────
async function streamInto(threadId: string, assistantId: string) {
  const s = useStore.getState();
  const provider = resolveProvider(s.activeProviderId, s);
  const patch = (partial: Partial<ChatMessage>) => {
    useStore.setState((st) => ({
      messages: st.messages.map((m) => (m.id === assistantId ? { ...m, ...partial } : m)),
    }));
  };

  if (!provider) {
    const err = classifyError(new Error("Provider is no longer configured"), {
      providerId: s.activeProviderId,
      modelId: s.activeModelId,
    });
    patch({ error: err });
    await persistAssistant(assistantId, { error: err });
    useStore.setState({ streamingMessageId: null });
    return;
  }

  // Kilo Gateway: :free models work anonymously, but paid models need a
  // signed-in Kilo key. Fail fast with guidance instead of a cryptic 401
  // round-trip ("You need to sign in to use this model").
  if (provider.id === "kilo" && !provider.apiKey && !s.activeModelId.includes(":free")) {
    const err = classifyError(
      new ProviderError("You need to sign in to use this model.", 401, {
        error: { code: "PAID_MODEL_AUTH_REQUIRED", message: "You need to sign in to use this model." },
        error_type: "paid_model_auth_required",
      }),
      { providerId: provider.id, providerName: provider.name, modelId: s.activeModelId },
    );
    patch({ error: err });
    await persistAssistant(assistantId, { error: err });
    useStore.setState({ streamingMessageId: null });
    return;
  }

  // Budget hard cap: refuse to spend past the user's limit before any
  // network call. Spend is the lifetime estimate (resettable in Settings).
  if (s.budgetHardUsd > 0 && s.totalSpendUsd >= s.budgetHardUsd) {
    const err: MessageError = {
      kind: "budget",
      title: "Budget limit reached",
      message: `Estimated spend is \u2248 ${formatUsd(s.totalSpendUsd)}, at your ${formatUsd(s.budgetHardUsd)} hard budget cap, so this request was not sent. Raise or remove the cap \u2014 or reset the spend counters \u2014 in Settings \u2192 Data & Backup.`,
      providerId: provider.id,
      modelId: s.activeModelId,
    };
    patch({ error: err });
    await persistAssistant(assistantId, { error: err });
    useStore.setState({ streamingMessageId: null });
    return;
  }

  const thread = await storage.getThread(threadId);
  const history = await storage.listMessages(threadId);
  const wire: WireMessage[] = history
    .filter((m) => m.id !== assistantId && !m.error)
    .map((m) => ({
      role: m.role,
      content: m.content,
      images: m.attachments?.filter((a) => a.dataUrl?.startsWith("data:image")).map((a) => a.dataUrl!),
    }));

  abortController = new AbortController();
  const mediaParts: NonNullable<ChatMessage["media"]> = [];
  let toolCallsAcc: NonNullable<ChatMessage["toolCalls"]> = [];
  let audioB64 = "";
  const startedAt = Date.now();
  let thinkingStartedAt: number | undefined;
  let wasAborted = false;
  let lastFlush = 0;
  const current: ChatMessage = {
    id: assistantId,
    threadId,
    role: "assistant",
    content: "",
    reasoning: "",
    createdAt: Date.now(),
    modelId: s.activeModelId,
    providerId: s.activeProviderId,
  };

  let sawStreamChunk = false;
  const runAttempt = async (p: ResolvedProvider) => {
    const adapter = adapterFor(p);
    for await (const chunk of adapter.streamChat({
      provider: p,
      modelId: s.activeModelId,
      messages: wire,
      system: thread?.systemPrompt || undefined,
      temperature: s.temperature,
      thinkingEnabled: s.thinkingEnabled,
      webSearch: s.webSearchEnabled,
      audioVoice: s.audioReplies ? s.audioVoice : undefined,
      signal: abortController?.signal,
    })) {
      sawStreamChunk = true;
      if (chunk.reasoning) {
        if (!thinkingStartedAt) thinkingStartedAt = Date.now();
        current.reasoning = (current.reasoning ?? "") + chunk.reasoning;
      }
      if (chunk.content) {
        if (thinkingStartedAt && !current.thinkingMs) {
          current.thinkingMs = Date.now() - thinkingStartedAt;
        }
        current.content += chunk.content;
      }
      if (chunk.usage) current.tokens = chunk.usage;
      if (chunk.media?.length) {
        mediaParts.push(...chunk.media);
        current.media = [...mediaParts];
      }
      if (chunk.audioData) audioB64 += chunk.audioData;
      if (chunk.toolCalls?.length) {
        toolCallsAcc = mergeToolCalls(toolCallsAcc, chunk.toolCalls);
        current.toolCalls = toolCallsAcc;
      }
      patch({
        content: current.content,
        reasoning: current.reasoning,
        thinkingStartedAt,
        thinkingMs: current.thinkingMs,
        tokens: current.tokens,
        media: current.media ? [...current.media] : undefined,
        toolCalls: current.toolCalls,
      });
      const now = Date.now();
      if (now - lastFlush > 120) {
        lastFlush = now;
        await storage.putMessage({ ...current });
      }
    }
  };

  try {
    try {
      await runAttempt(provider);
      if (typeof provider.apiKeyIndex === "number") {
        noteKeySuccess(provider.id, provider.apiKeyIndex);
      }
    } catch (firstErr) {
      // Rotate to the backup key only when nothing has streamed yet, so a
      // retry can never duplicate partial output.
      const rotated = sawStreamChunk ? null : swappedProviderKeys(provider);
      if (!rotated || !isKeyFailureWorthy(firstErr)) throw firstErr;
      noteKeyFailure(provider.id, provider.apiKeyIndex ?? 0);
      await runAttempt(rotated);
      if (typeof rotated.apiKeyIndex === "number") {
        noteKeySuccess(rotated.id, rotated.apiKeyIndex);
      }
      useStore.getState().setFailoverNotice(
        `Primary key failed for ${provider.name} — switched to your backup key.`,
      );
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      wasAborted = true;
      // User pressed stop: drop the placeholder rather than saving a stub.
      await storage.deleteMessage(assistantId);
      useStore.setState((st) => ({
        messages: st.messages.filter((m) => m.id !== assistantId),
        streamingMessageId: null,
      }));
      return;
    }
    const classified = classifyError(err, {
      providerId: provider.id,
      providerName: provider.name,
      modelId: s.activeModelId,
    });
    current.error = classified;
    useStore.getState().recordModelError(provider.id, s.activeModelId, classified.title);
    patch({ error: classified, content: current.content, reasoning: current.reasoning });
  } finally {
    if (audioB64) {
      mediaParts.push({
        kind: "audio",
        dataUrl: `data:audio/wav;base64,${audioB64}`,
        mime: "audio/wav",
      });
    }
    if (mediaParts.length) current.media = [...mediaParts];
    if (current.thinkingMs === undefined && thinkingStartedAt) {
      current.thinkingMs = Date.now() - thinkingStartedAt;
    }
    current.latencyMs = Date.now() - startedAt;
    patch({ latencyMs: current.latencyMs, toolCalls: current.toolCalls });
    if (!wasAborted && !current.error) {
      useStore.getState().recordModelSuccess(provider.id, s.activeModelId);
    }
    if (!wasAborted) {
      // Token + cost accounting. Prefer provider-reported usage; estimate
      // any missing side from text length (flagged via usageEstimated).
      // Skipped for instant failures (auth/network) where nothing was
      // produced and no usage was reported — no upstream spend occurred.
      const providerReported =
        current.tokens?.prompt !== undefined || current.tokens?.completion !== undefined;
      const producedOutput =
        (current.content?.length ?? 0) > 0 ||
        (current.reasoning?.length ?? 0) > 0 ||
        (current.media?.length ?? 0) > 0;
      if (providerReported || producedOutput) {
        let promptTokens = current.tokens?.prompt;
        let completionTokens = current.tokens?.completion;
        let estimated = false;
        if (promptTokens === undefined) {
          const promptChars =
            wire.reduce((n, m) => n + (m.content?.length ?? 0), 0) +
            (thread?.systemPrompt?.length ?? 0);
          promptTokens = Math.ceil(promptChars / 4);
          estimated = true;
        }
        if (completionTokens === undefined) {
          completionTokens = Math.ceil(
            ((current.content?.length ?? 0) + (current.reasoning?.length ?? 0)) / 4,
          );
          estimated = true;
        }
        current.tokens = { prompt: promptTokens, completion: completionTokens };
        if (estimated) current.usageEstimated = true;
        const catalogModel = modelsForProvider(s.activeProviderId, s.modelCache).find(
          (m) => m.id === s.activeModelId,
        );
        const est = estimateCostUsd({
          modelId: s.activeModelId,
          providerId: s.activeProviderId,
          model: catalogModel,
          promptTokens: promptTokens ?? 0,
          completionTokens: completionTokens ?? 0,
        });
        if (est.usd !== undefined) current.costUsd = est.usd;
        patch({
          tokens: current.tokens,
          costUsd: current.costUsd,
          usageEstimated: current.usageEstimated,
        });
        useStore.setState((st) => ({
          totalSpendUsd: st.totalSpendUsd + (est.usd ?? 0),
          totalPromptTokens: st.totalPromptTokens + (promptTokens ?? 0),
          totalCompletionTokens: st.totalCompletionTokens + (completionTokens ?? 0),
        }));
      }
      await storage.putMessage({ ...current });
      // keep thread's model in sync
      if (thread) {
        await storage.putThread({
          ...thread,
          providerId: s.activeProviderId,
          modelId: s.activeModelId,
          updatedAt: Date.now(),
        });
      }
    }
    useStore.setState({ streamingMessageId: null });
    void useStore.getState().refreshThreads();
    void maybeAutoTitle(threadId, assistantId);
  }
}

// One-shot topic title after the first successful reply in a thread whose
// title is still machine-derived (titleAuto). Silent on every failure path:
// the question-derived title simply stays.
async function maybeAutoTitle(threadId: string, assistantId: string): Promise<void> {
  try {
    const state = useStore.getState();
    if (!state.autoTitleEnabled || state.vaultLocked) return;
    const thread = await storage.getThread(threadId);
    if (!thread?.titleAuto) return;
    const msgs = await storage.listMessages(threadId);
    const userMsg = msgs.find((m) => m.role === "user");
    const reply = msgs.find((m) => m.id === assistantId);
    if (!userMsg || !reply || reply.error || !reply.content?.trim()) return;
    // Claim the one-shot before the request so retries/races can't refire.
    await storage.putThread({ ...thread, titleAuto: false });
    const provider = resolveProvider(reply.providerId || thread.providerId, useStore.getState());
    const modelId = reply.modelId || thread.modelId;
    if (!provider || !modelId) return;
    const adapter = adapterFor(provider);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 20_000);
    let text = "";
    try {
      for await (const chunk of adapter.streamChat({
        provider,
        modelId,
        messages: [
          {
            role: "system",
            content:
              "You write short chat titles. Reply with ONLY the title: 3 to 6 words describing the topic, no quotes, no trailing punctuation, no explanation.",
          },
          {
            role: "user",
            content: `Question:\n${userMsg.content.slice(0, 1200)}\n\nReply begins:\n${reply.content.slice(0, 1800)}`,
          },
        ],
        temperature: 0,
        thinkingEnabled: false,
        signal: ac.signal,
      })) {
        if (chunk.content) {
          text += chunk.content;
          if (text.length > 400) break;
        }
      }
    } finally {
      clearTimeout(timer);
    }
    const title = cleanAutoTitle(text);
    if (!title) return;
    const fresh = await storage.getThread(threadId);
    // If the title changed since we claimed it, the user renamed meanwhile.
    if (!fresh || fresh.title !== thread.title) return;
    await storage.putThread({ ...fresh, title, titleAuto: false });
    await useStore.getState().refreshThreads();
  } catch {
    /* silent fallback: keep the question-derived title */
  }
}

async function persistAssistant(id: string, partial: Partial<ChatMessage>) {
  const msg = useStore.getState().messages.find((m) => m.id === id);
  if (msg) await storage.putMessage({ ...msg, ...partial });
}

// Re-exports used by components (kept here so imports stay tidy).
export { modelsForProvider, providerDisplayName, customProviderId, detectFamily };
export { parseBackup };
