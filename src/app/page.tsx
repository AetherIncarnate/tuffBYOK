"use client";

import { useEffect } from "react";
import { ArrowUpRight, Code2, Dices, PenLine, Telescope } from "lucide-react";
import { useStore } from "@/store/useStore";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { Composer } from "@/components/Composer";
import { MessageList } from "@/components/MessageList";
import { ArtifactPanel } from "@/components/ArtifactPanel";
import { SettingsModal } from "@/components/SettingsModal";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { VaultGate } from "@/components/VaultGate";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { detectFamily } from "@/lib/models/detect";
import { handleOneDriveReturn } from "@/lib/cloud/oneDrive";
import { useSupabaseSync } from "@/lib/supabase/useSupabaseSync";

const SUGGESTIONS = [
  {
    icon: <Code2 size={15} />,
    title: "Explain like I'm a dev",
    prompt: "Explain how HTTPS/TLS works, with a short code-flavored analogy and a tiny diagram in text.",
  },
  {
    icon: <PenLine size={15} />,
    title: "Draft something great",
    prompt: "Write a punchy product launch tweet thread for a frosted-glass AI chat app that runs entirely in the browser.",
  },
  {
    icon: <Telescope size={15} />,
    title: "Think deeply",
    prompt: "Compare three ways to store app data client-side (localStorage, IndexedDB, OPFS). Trade-offs, limits, and when you'd pick each.",
  },
];

function EmptyState() {
  const send = useStore((s) => s.send);
  const activeModelId = useStore((s) => s.activeModelId);
  const activeProviderId = useStore((s) => s.activeProviderId);
  const setModelPickerOpen = useStore((s) => s.setModelPickerOpen);
  const surpriseMe = useStore((s) => s.surpriseMe);

  const providerLabel = activeProviderId.startsWith("custom:")
    ? "your custom router"
    : activeProviderId;

  return (
    <div className="flex flex-1 justify-center overflow-y-auto px-4">
      <div className="w-full max-w-xl pt-14 sm:pt-20">
        <div className="flex items-center gap-3">
          <BrandIcon family={detectFamily(activeModelId)} size={28} modelId={activeModelId} />
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-50">
              Start a conversation
            </h1>
            <p className="text-[13px] text-zinc-500">
              {activeModelId} · via {providerLabel}.{" "}
              <button
                onClick={() => setModelPickerOpen(true)}
                className="text-zinc-200 underline-offset-2 hover:underline"
              >
                Change model
              </button>
            </p>
          </div>
        </div>

        <button
          onClick={() => void surpriseMe()}
          className="glass-inset group mt-5 inline-flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.08]"
          title="Pick a random free model and send a random prompt"
        >
          <Dices size={15} className="text-zinc-200 transition group-hover:rotate-180" />
          Surprise me
          <span className="text-xs font-normal text-zinc-500">random free model + prompt</span>
        </button>

        <div className="mt-4 flex flex-col gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s.title}
              onClick={() => void send(s.prompt)}
              className="glass-inset group flex items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-left transition hover:border-white/[0.12] hover:bg-white/[0.05]"
            >
              <span className="text-zinc-500 group-hover:text-white">{s.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-zinc-200">
                  {s.title}
                </span>
                <span className="block truncate text-xs text-zinc-500">{s.prompt}</span>
              </span>
              <ArrowUpRight
                size={14}
                className="shrink-0 text-zinc-600 opacity-0 transition group-hover:opacity-100"
              />
            </button>
          ))}
        </div>

        <p className="mt-5 px-1 font-mono text-[11px] text-zinc-600">
          Keys stay in this browser · chats in IndexedDB · ⌘K new chat
        </p>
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

  useSupabaseSync();

  useEffect(() => {
    // Complete a pending OneDrive OAuth redirect (PKCE) if we just returned
    // from Microsoft sign-in, then surface the result in Settings → Data.
    void handleOneDriveReturn()
      .then((handled) => {
        if (handled) useStore.getState().setSettingsOpen(true, "data");
      })
      .catch(() => undefined);
    void boot();
    if (window.innerWidth < 1024) setSidebarOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("light", theme === "light");
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        document.getElementById("composer-input")?.focus();
        return;
      }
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
      <ErrorBoundary>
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
        <ArtifactPanel />
      </div>
      <SettingsModal />
      <VaultGate />
      </ErrorBoundary>
    </div>
  );
}
