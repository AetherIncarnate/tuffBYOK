"use client";

import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Keyboard,
  MessageSquareDashed,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings as SettingsIcon,
  Trash2,
  X,
} from "lucide-react";
import { useStore } from "@/store/useStore";
import type { Thread } from "@/lib/types";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { detectFamily } from "@/lib/models/detect";
import { PROVIDERS, getProviderDef } from "@/lib/providers/registry";
import { hasKeyFor } from "./TopBar";
import { storage } from "@/lib/storage/indexedDb";
import { formatTokenCount, formatUsd } from "@/lib/pricing";
import { cn, timeAgo } from "@/lib/utils/cn";

function groupLabel(ts: number): string {
  const now = new Date();
  const d = new Date(ts);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.floor((startOf(now) - startOf(d)) / 86400000);
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays <= 7) return "Previous 7 Days";
  return "Older";
}

const GROUP_ORDER = ["Pinned", "Today", "Yesterday", "Previous 7 Days", "Older"];

function ThreadRow({ thread }: { thread: Thread }) {
  const active = useStore((s) => s.activeThreadId === thread.id);
  const selectThread = useStore((s) => s.selectThread);
  const deleteThread = useStore((s) => s.deleteThread);
  const togglePin = useStore((s) => s.togglePin);
  const renameThread = useStore((s) => s.renameThread);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [copied, setCopied] = useState(false);

  const saveRename = (value: string) => {
    setRenaming(false);
    if (value.trim() && value.trim() !== thread.title) void renameThread(thread.id, value);
  };

  const copyTranscript = async () => {
    const msgs = await storage.listMessages(thread.id);
    const md = [
      `# ${thread.title}`,
      "",
      ...msgs
        .filter((m) => !m.error && m.content.trim())
        .map((m) =>
          m.role === "user"
            ? `## You\n\n${m.content}`
            : `## ${m.modelId ?? "Assistant"}\n\n${m.content}`,
        ),
    ].join("\n\n");
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div
      className={cn(
        "group relative flex cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 transition",
        active
          ? "border border-white/[0.07] bg-white/[0.06]"
          : "border border-transparent hover:bg-white/[0.035]",
      )}
      onClick={() => void selectThread(thread.id)}
    >
      <BrandIcon
        family={detectFamily(thread.modelId)}
        size={16}
        modelId={thread.modelId}
        providerId={thread.providerId}
        providerBaseUrl={getProviderDef(thread.providerId)?.baseUrl}
      />
      <div className="min-w-0 flex-1">
        {renaming ? (
          <input
            autoFocus
            defaultValue={thread.title}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => saveRename(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveRename(e.currentTarget.value);
              if (e.key === "Escape") setRenaming(false);
            }}
            className="w-full rounded-[6px] border border-violet-400/40 bg-black/30 px-1.5 py-0.5 text-[13px] font-medium text-zinc-100 outline-none"
          />
        ) : (
          <p className="truncate text-[13px] font-medium text-zinc-200">{thread.title}</p>
        )}
        <p className="truncate text-[11px] text-zinc-500">
          {thread.modelId} · {timeAgo(thread.updatedAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition md:opacity-0 md:group-hover:opacity-100">
        <button
          title={thread.pinned ? "Unpin" : "Pin"}
          onClick={(e) => {
            e.stopPropagation();
            void togglePin(thread.id);
          }}
          className="rounded-[6px] p-1.5 text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
        >
          {thread.pinned ? <PinOff size={13} /> : <Pin size={13} />}
        </button>
        <button
          title="Rename chat"
          onClick={(e) => {
            e.stopPropagation();
            setRenaming(true);
          }}
          className="rounded-[6px] p-1.5 text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
        >
          <Pencil size={13} />
        </button>
        <button
          title="Copy transcript as Markdown"
          onClick={(e) => {
            e.stopPropagation();
            void copyTranscript();
          }}
          className="rounded-[6px] p-1.5 text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
        >
          {copied ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
        </button>
        <button
          title="Delete chat"
          onClick={(e) => {
            e.stopPropagation();
            if (confirmDelete) void deleteThread(thread.id);
            else setConfirmDelete(true);
          }}
          onBlur={() => setConfirmDelete(false)}
          className={cn(
            "rounded-[6px] p-1.5 hover:bg-red-400/10 hover:text-red-300",
            confirmDelete ? "bg-red-400/10 text-red-300 opacity-100" : "text-zinc-400",
          )}
        >
          <Trash2 size={13} />
        </button>
      </div>
      {confirmDelete && (
        <span className="absolute -top-2 right-2 rounded-[6px] bg-red-500 px-1.5 py-0.5 text-[10px] font-medium text-white">
          Click again to delete
        </span>
      )}
    </div>
  );
}

function ShortcutsModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rows: Array<[string, string]> = [
    ["⌘K / Ctrl+K", "New chat"],
    ["⌘\\ / Ctrl+\\", "Toggle sidebar"],
    ["/", "Jump to the composer"],
    ["↑ / ↓ + Enter", "Navigate & pick in the model menu"],
    ["Esc", "Close menus & dialogs"],
    ["Enter", "Send message"],
    ["Shift+Enter", "New line"],
  ];

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        className="glass-strong w-full max-w-sm rounded-[20px] p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-zinc-50">Keyboard shortcuts</h3>
          <button
            onClick={onClose}
            className="rounded-[8px] p-1.5 text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-100"
            aria-label="Close shortcuts"
          >
            <X size={16} />
          </button>
        </div>
        <div className="mt-3 grid gap-0.5">
          {rows.map(([keys, label]) => (
            <div key={label} className="flex items-center justify-between gap-3 py-1.5">
              <span className="text-[13px] text-zinc-400">{label}</span>
              <span className="flex shrink-0 gap-1">
                {keys.split(" / ").map((part) => (
                  <kbd
                    key={part}
                    className="rounded-[6px] border border-white/[0.12] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-zinc-200"
                  >
                    {part}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-zinc-600">
          On Windows/Linux, use Ctrl in place of ⌘.
        </p>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

function SidebarFooter() {
  const threads = useStore((s) => s.threads);
  const apiKeys = useStore((s) => s.apiKeys);
  const secondaryApiKeys = useStore((s) => s.secondaryApiKeys);
  const customEndpoints = useStore((s) => s.customEndpoints);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const connected = PROVIDERS.filter((p) => hasKeyFor(p.id, { apiKeys, secondaryApiKeys, customEndpoints }));
  const [storageLabel, setStorageLabel] = useState("IndexedDB · local");
  const totalSpendUsd = useStore((s) => s.totalSpendUsd);
  const totalCompletionTokens = useStore((s) => s.totalCompletionTokens);
  useEffect(() => {
    let alive = true;
    navigator.storage
      ?.estimate?.()
      .then((est) => {
        if (!alive || !est) return;
        const used = est.usage ?? 0;
        const mb = used / 1048576;
        setStorageLabel(
          mb >= 1 ? `${mb.toFixed(1)} MB · IndexedDB` : `${Math.max(1, Math.round(used / 1024))} KB · IndexedDB`,
        );
      })
      .catch(() => {
        /* estimate unavailable */
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="shrink-0">
      <div className="glass-inset rounded-[14px] px-3 py-3">
        <p className="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
          Providers
        </p>
        {connected.length === 0 ? (
          <button
            onClick={() => setSettingsOpen(true, "providers")}
            className="text-xs leading-5 text-zinc-500 transition hover:text-zinc-300"
          >
            No keys connected yet. Add one to start chatting.
          </button>
        ) : (
          <button
            onClick={() => setSettingsOpen(true, "providers")}
            title={connected.map((p) => p.name).join(", ")}
            className="flex w-full items-center gap-2 rounded-[6px] px-1 text-left text-xs text-zinc-400 transition hover:text-zinc-100"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            <span className="min-w-0 flex-1 truncate">
              {connected.map((p) => p.name).join(", ")}
            </span>
            <span className="shrink-0 text-[11px] text-zinc-600">
              {connected.length} connected
            </span>
          </button>
        )}

        <div className="my-2.5 border-t border-white/[0.06]" />

        <div className="flex flex-col gap-1 text-[11px] text-zinc-500">
          <div className="flex items-center justify-between">
            <span>New chat</span>
            <kbd className="rounded-[4px] border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">⌘K</kbd>
          </div>
          <div className="flex items-center justify-between">
            <span>Toggle sidebar</span>
            <kbd className="rounded-[4px] border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">⌘\</kbd>
          </div>
          <div className="flex items-center justify-between pt-1">
            <span>{threads.length} {threads.length === 1 ? "chat" : "chats"}</span>
            <span className="font-mono text-[10px] text-zinc-600">{storageLabel}</span>
          </div>
          {totalSpendUsd > 0 && (
            <div className="flex items-center justify-between">
              <span>Estimated spend</span>
              <span className="font-mono text-[10px] text-zinc-500">
                ≈ {formatUsd(totalSpendUsd)}
                {totalCompletionTokens > 0
                  ? ` · ${formatTokenCount(totalCompletionTokens)} tok`
                  : ""}
              </span>
            </div>
          )}
        </div>
      </div>

      <button
        onClick={() => setShowShortcuts(true)}
        className="glass-inset mt-2 flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-sm text-zinc-300 transition hover:bg-white/[0.05]"
      >
        <Keyboard size={15} className="text-zinc-500" />
        Keyboard shortcuts
      </button>
      <button
        onClick={() => setSettingsOpen(true, "providers")}
        className="glass-inset mt-2 flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-sm text-zinc-300 transition hover:bg-white/[0.05]"
      >
        <SettingsIcon size={15} className="text-zinc-500" />
        API Keys &amp; Settings
      </button>
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
    </div>
  );
}

export function Sidebar() {
  const threads = useStore((s) => s.threads);
  const searchThreadIds = useStore((s) => s.searchThreadIds);
  const newThread = useStore((s) => s.newThread);
  const runSearch = useStore((s) => s.runSearch);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const [query, setQuery] = useState("");

  const grouped = useMemo(() => {
    const visible = searchThreadIds
      ? threads.filter((t) => searchThreadIds.includes(t.id))
      : threads;
    const map = new Map<string, Thread[]>();
    for (const t of visible) {
      const label = !searchThreadIds && t.pinned ? "Pinned" : groupLabel(t.updatedAt);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(t);
    }
    return GROUP_ORDER.filter((g) => map.has(g)).map((g) => ({
      label: g,
      items: map.get(g)!,
    }));
  }, [threads, searchThreadIds]);

  return (
    <>
      {/* Mobile scrim */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm md:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <aside
        className={cn(
          "glass-strong fixed inset-y-0 left-0 z-40 flex w-[280px] shrink-0 flex-col gap-2.5 border-r p-3 transition-all duration-300 md:static md:z-auto",
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0 md:-ml-[280px]",
        )}
      >
        {/* Wordmark — flat, no decorative tile art */}
        <div className="flex items-center gap-2.5 px-1 pt-1">
          <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-violet-600 text-[13px] font-bold text-white">
            T
          </div>
          <div className="leading-tight">
            <p className="text-[14px] font-semibold tracking-tight text-zinc-50">
              Tuff<span className="font-mono font-medium text-zinc-500">BYOK</span>
            </p>
            <p className="text-[11px] text-zinc-500">Bring your own key</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="ml-auto rounded-[8px] p-1.5 text-zinc-400 hover:bg-white/[0.06] md:hidden"
            aria-label="Close sidebar"
          >
            <X size={15} />
          </button>
        </div>

        {/* New chat */}
        <button
          onClick={() => void newThread()}
          className="flex items-center gap-2 rounded-[10px] bg-violet-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-violet-500 active:scale-[0.99]"
        >
          <Plus size={15} /> New Chat
          <kbd className="ml-auto rounded-[4px] bg-black/25 px-1.5 py-0.5 font-mono text-[10px] text-violet-100">⌘K</kbd>
        </button>

        {/* Search */}
        <div className="glass-inset flex items-center gap-2 rounded-[10px] px-2.5 py-2">
          <Search size={14} className="shrink-0 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              void runSearch(e.target.value);
            }}
            placeholder="Search chats…"
            className="w-full bg-transparent text-sm text-zinc-200 outline-none placeholder:text-zinc-500"
          />
          {query && (
            <button
              onClick={() => {
                setQuery("");
                void runSearch("");
              }}
              className="text-zinc-500 hover:text-zinc-200"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Thread list */}
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          {grouped.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <MessageSquareDashed size={20} className="text-zinc-600" />
              <p className="text-xs leading-5 text-zinc-500">
                {query ? "No chats match your search." : "No chats yet."}
              </p>
              {!query && (
                <button
                  onClick={() => void newThread()}
                  className="text-xs font-medium text-violet-300 hover:text-violet-200"
                >
                  Start a new conversation
                </button>
              )}
            </div>
          )}
          {grouped.map((group) => (
            <div key={group.label} className="mb-4">
              <p className="mb-1.5 px-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                {group.label}
              </p>
              <div className="flex flex-col gap-0.5">
                {group.items.map((t) => (
                  <ThreadRow key={t.id} thread={t} />
                ))}
              </div>
            </div>
          ))}
        </div>

        <SidebarFooter />
      </aside>
    </>
  );
}
