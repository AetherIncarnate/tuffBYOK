"use client";

import { useEffect } from "react";
import { motion } from "framer-motion";
import { Code2, PenLine, Sparkles, Telescope } from "lucide-react";
import { useStore } from "@/store/useStore";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { Composer } from "@/components/Composer";
import { MessageList } from "@/components/MessageList";
import { SettingsModal } from "@/components/SettingsModal";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { detectFamily } from "@/lib/models/detect";

const SUGGESTIONS = [
  {
    icon: <Code2 size={17} className="text-cyan-300" />,
    title: "Explain like I'm a dev",
    prompt: "Explain how HTTPS/TLS works, with a short code-flavored analogy and a tiny diagram in text.",
  },
  {
    icon: <PenLine size={17} className="text-violet-300" />,
    title: "Draft something great",
    prompt: "Write a punchy product launch tweet thread for a frosted-glass AI chat app that runs entirely in the browser.",
  },
  {
    icon: <Telescope size={17} className="text-amber-300" />,
    title: "Think deeply",
    prompt: "Compare three ways to store app data client-side (localStorage, IndexedDB, OPFS). Trade-offs, limits, and when you'd pick each.",
  },
];

function EmptyState() {
  const send = useStore((s) => s.send);
  const activeModelId = useStore((s) => s.activeModelId);
  const activeProviderId = useStore((s) => s.activeProviderId);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const setModelPickerOpen = useStore((s) => s.setModelPickerOpen);

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-10">
      <div className="w-full max-w-2xl text-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-[0_0_40px_rgba(129,140,248,0.5)]"
        >
          <BrandIcon family={detectFamily(activeModelId)} size={34} className="text-white" />
        </motion.div>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl"
        >
          What should we build?
        </motion.h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-zinc-400">
          You&apos;re chatting with{" "}
          <button
            onClick={() => setModelPickerOpen(true)}
            className="font-medium text-indigo-300 underline-offset-2 hover:underline"
          >
            {activeModelId}
          </button>{" "}
          via {activeProviderId.startsWith("custom:") ? "your custom router" : activeProviderId}. Keys
          never leave this browser; chats live in IndexedDB.
        </p>

        <div className="mt-8 grid gap-3 text-left sm:grid-cols-3">
          {SUGGESTIONS.map((s, i) => (
            <motion.button
              key={s.title}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 + i * 0.07 }}
              onClick={() => void send(s.prompt)}
              className="glass group rounded-3xl p-4 transition hover:bg-white/[0.07]"
            >
              <span className="mb-3 flex">{s.icon}</span>
              <span className="block text-sm font-semibold text-zinc-100">{s.title}</span>
              <span className="mt-1 block text-xs leading-5 text-zinc-500 group-hover:text-zinc-400">
                {s.prompt}
              </span>
            </motion.button>
          ))}
        </div>

        <button
          onClick={() => setSettingsOpen(true, "providers")}
          className="mt-8 inline-flex items-center gap-2 text-sm text-zinc-400 transition hover:text-zinc-100"
        >
          <Sparkles size={15} className="text-indigo-300" />
          Connect more providers, routers &amp; models
        </button>
      </div>
    </div>
  );
}

export default function Home() {
  const boot = useStore((s) => s.boot);
  const booted = useStore((s) => s.booted);
  const theme = useStore((s) => s.theme);
  const messages = useStore((s) => s.messages);
  const newThread = useStore((s) => s.newThread);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const sidebarOpen = useStore((s) => s.sidebarOpen);

  useEffect(() => {
    void boot();
    // Mobile: start with sidebar hidden
    if (window.innerWidth < 768) setSidebarOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("light", theme === "light");
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        void newThread();
      }
      if (mod && e.key === "\\") {
        e.preventDefault();
        setSidebarOpen(!sidebarOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newThread, setSidebarOpen, sidebarOpen]);

  return (
    <div className="relative flex h-dvh overflow-hidden">
      <div className="mesh-canvas" aria-hidden="true" />
      <div className="relative z-10 flex min-w-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          {!booted ? (
            <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
              Opening your workspace…
            </div>
          ) : messages.length === 0 ? (
            <EmptyState />
          ) : (
            <MessageList />
          )}
          <Composer />
        </main>
      </div>
      <SettingsModal />
    </div>
  );
}
