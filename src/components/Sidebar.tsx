"use client";

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Pin,
  PinOff,
  Plus,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useStore } from "@/store/useStore";
import type { Thread } from "@/lib/types";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { detectFamily } from "@/lib/models/detect";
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
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div
      className={cn(
        "group relative flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition",
        active
          ? "border border-white/[0.08] bg-white/[0.08]"
          : "border border-transparent hover:bg-white/[0.045]",
      )}
      onClick={() => void selectThread(thread.id)}
    >
      <BrandIcon family={detectFamily(thread.modelId)} size={15} className="opacity-80" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-zinc-200">{thread.title}</p>
        <p className="truncate text-[11px] text-zinc-500">
          {thread.modelId} · {timeAgo(thread.updatedAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
        <button
          title={thread.pinned ? "Unpin" : "Pin"}
          onClick={(e) => {
            e.stopPropagation();
            void togglePin(thread.id);
          }}
          className="rounded-md p-1.5 text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100"
        >
          {thread.pinned ? <PinOff size={13} /> : <Pin size={13} />}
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
            "rounded-md p-1.5 hover:bg-red-400/15 hover:text-red-300",
            confirmDelete ? "bg-red-400/15 text-red-300 opacity-100" : "text-zinc-400",
          )}
        >
          <Trash2 size={13} />
        </button>
      </div>
      {confirmDelete && (
        <span className="absolute -top-2 right-2 rounded-md bg-red-500 px-1.5 py-0.5 text-[10px] font-medium text-white">
          Click again to delete
        </span>
      )}
    </div>
  );
}

export function Sidebar() {
  const threads = useStore((s) => s.threads);
  const searchThreadIds = useStore((s) => s.searchThreadIds);
  const newThread = useStore((s) => s.newThread);
  const runSearch = useStore((s) => s.runSearch);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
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
          "glass-strong fixed inset-y-0 left-0 z-40 flex w-[290px] shrink-0 flex-col gap-3 border-r p-3.5 transition-all duration-300 md:static md:z-auto",
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0 md:-ml-[290px]",
        )}
      >
        {/* Brand */}
        <div className="flex items-center gap-2.5 px-1.5 pt-1">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-[0_0_18px_rgba(129,140,248,0.45)]">
            <Sparkles size={17} className="text-white" />
          </div>
          <div className="leading-tight">
            <p className="text-[15px] font-semibold tracking-tight text-zinc-50">TuffBYOK</p>
            <p className="text-[11px] text-zinc-500">Bring your own key</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="ml-auto rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.07] md:hidden"
            aria-label="Close sidebar"
          >
            <X size={16} />
          </button>
        </div>

        {/* New chat */}
        <button
          onClick={() => void newThread()}
          className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500/90 to-violet-500/90 px-4 py-2.5 text-sm font-medium text-white shadow-[0_4px_20px_rgba(99,102,241,0.45)] transition hover:brightness-110 active:scale-[0.99]"
        >
          <Plus size={16} /> New Chat
          <kbd className="ml-auto rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
        </button>

        {/* Search */}
        <div className="glass-inset flex items-center gap-2 rounded-xl px-3 py-2">
          <Search size={15} className="shrink-0 text-zinc-500" />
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
              <X size={14} />
            </button>
          )}
        </div>

        {/* Thread list */}
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          {grouped.length === 0 && (
            <p className="px-2 py-6 text-center text-[13px] leading-5 text-zinc-500">
              {query ? "No chats match your search." : "No chats yet. Start a new conversation above."}
            </p>
          )}
          {grouped.map((group) => (
            <div key={group.label} className="mb-4">
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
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

        {/* Footer */}
        <button
          onClick={() => setSettingsOpen(true, "providers")}
          className="glass-inset flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-zinc-300 transition hover:bg-white/[0.06]"
        >
          <SettingsIcon size={16} className="text-zinc-400" />
          API Keys &amp; Settings
          <span className="ml-auto text-[11px] text-zinc-500">100% local</span>
        </button>
      </aside>
    </>
  );
}
