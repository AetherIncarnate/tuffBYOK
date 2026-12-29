"use client";

import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain,
  Check,
  ChevronDown,
  Eye,
  KeyRound,
  Loader2,
  Moon,
  PanelLeft,
  RefreshCw,
  Search,
  Sun,
  Zap,
} from "lucide-react";
import { useStore } from "@/store/useStore";
import { allProviderIds, getProviderDef, modelsForProvider, providerDisplayName, resolveProvider } from "@/lib/providers/registry";
import type { ModelInfo } from "@/lib/types";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { detectFamily, formatContext, isFastModel } from "@/lib/models/detect";
import { cn } from "@/lib/utils/cn";

export function hasKeyFor(providerId: string, state: {
  apiKeys: Record<string, string>;
  customEndpoints: { id: string; baseUrl: string }[];
}): boolean {
  if (providerId.startsWith("custom:")) {
    return state.customEndpoints.some((e) => e.id === providerId.slice(7) && !!e.baseUrl);
  }
  const def = getProviderDef(providerId);
  if (def && !def.requiresKey) return true;
  return !!state.apiKeys[providerId];
}

/** Restrained capability indicators for picker rows — small neutral glyphs, not rainbow pills. */
function CapIcons({ model }: { model?: ModelInfo }) {
  if (!model) return null;
  return (
    <span className="flex shrink-0 items-center gap-2 text-zinc-500">
      {model.reasoning && (
        <span title="Reasoning / thinking model" className="inline-flex items-center gap-1 text-[11px]">
          <Brain size={12} className="text-violet-300" />
        </span>
      )}
      {model.vision && (
        <span title="Vision input" className="inline-flex items-center">
          <Eye size={12} />
        </span>
      )}
      {isFastModel(model.id) && (
        <span title="Fast / small model" className="inline-flex items-center">
          <Zap size={12} />
        </span>
      )}
      {model.contextLength ? (
        <span className="font-mono text-[10px] text-zinc-500">{formatContext(model.contextLength)}</span>
      ) : null}
    </span>
  );
}

// ─── Model picker popover ────────────────────────────────────────────────────
function ModelPicker() {
  const open = useStore((s) => s.modelPickerOpen);
  const setOpen = useStore((s) => s.setModelPickerOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const activeProviderId = useStore((s) => s.activeProviderId);
  const activeModelId = useStore((s) => s.activeModelId);
  const setActiveModel = useStore((s) => s.setActiveModel);
  const fetchModels = useStore((s) => s.fetchModels);
  const modelCache = useStore((s) => s.modelCache);
  const apiKeys = useStore((s) => s.apiKeys);
  const customEndpoints = useStore((s) => s.customEndpoints);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const [query, setQuery] = useState("");
  const [manualId, setManualId] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const providerIds = allProviderIds(useStore.getState());
  const models = useMemo(
    () => modelsForProvider(activeProviderId, modelCache),
    [activeProviderId, modelCache],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? models.filter((mm) => mm.id.toLowerCase().includes(q) || mm.name?.toLowerCase().includes(q)) : models;
    return list.slice(0, 80);
  }, [models, query]);

  const resolved = resolveProvider(activeProviderId, useStore.getState());
  const keyReady = hasKeyFor(activeProviderId, { apiKeys, customEndpoints });

  const sync = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      await fetchModels(activeProviderId);
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : "Sync failed. Check your key / endpoint.");
    } finally {
      setSyncing(false);
    }
  };

  const choose = (modelId: string) => {
    setActiveModel(activeProviderId, modelId);
    setOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="glass-strong absolute left-0 top-[calc(100%+8px)] z-50 flex max-h-[min(70vh,560px)] w-[min(92vw,420px)] flex-col overflow-hidden rounded-[14px]"
          >
            {/* Provider selector */}
            <div className="border-b border-white/[0.06] p-3">
              <p className="mb-2 px-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Provider / Router
              </p>
              <div className="flex flex-wrap gap-1.5">
                {providerIds.map((pid) => {
                  const name = providerDisplayName(pid, useStore.getState());
                  const ready = hasKeyFor(pid, { apiKeys, customEndpoints });
                  const isActive = pid === activeProviderId;
                  return (
                    <button
                      key={pid}
                      onClick={() => {
                        const def = getProviderDef(pid)?.defaultModels[0];
                        useStore.getState().setActiveModel(pid, def?.id ?? activeModelId);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-xs transition",
                        isActive
                          ? "border-violet-400/30 bg-violet-500/[0.12] text-zinc-50"
                          : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200",
                      )}
                    >
                      <span className={cn("h-1.5 w-1.5 rounded-full", ready ? "bg-emerald-400" : "bg-amber-400")} />
                      {name}
                    </button>
                  );
                })}
              </div>
              {!keyReady && (
                <button
                  onClick={() => {
                    setOpen(false);
                    setSettingsOpen(true, "providers");
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-amber-300 hover:text-amber-200"
                >
                  <KeyRound size={13} /> No key configured for {resolved?.name} — add one
                </button>
              )}
            </div>

            {/* Search + sync */}
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2.5">
              <div className="glass-inset flex min-w-0 flex-1 items-center gap-2 rounded-[10px] px-3 py-2">
                <Search size={14} className="shrink-0 text-zinc-500" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${models.length} models…`}
                  className="w-full bg-transparent text-sm outline-none placeholder:text-zinc-500"
                  autoFocus
                />
              </div>
              <button
                onClick={() => void sync()}
                disabled={syncing}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-xs text-zinc-300 transition hover:bg-white/[0.07] disabled:opacity-50"
                title="Sync live model catalog"
              >
                {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                Sync
              </button>
            </div>
            {syncError && (
              <p className="border-b border-red-400/20 bg-red-400/[0.06] px-4 py-2 text-xs text-red-200">
                {syncError}
              </p>
            )}

            {/* Model list */}
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {filtered.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-zinc-500">
                  No models loaded. Try Sync, or enter a model ID below.
                </p>
              )}
              {filtered.map((mod) => {
                const isActive = mod.id === activeModelId;
                return (
                  <button
                    key={mod.id}
                    onClick={() => choose(mod.id)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition",
                      isActive ? "bg-violet-500/[0.10]" : "hover:bg-white/[0.04]",
                    )}
                  >
                    <BrandIcon family={detectFamily(mod.id)} size={20} modelId={mod.id} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-zinc-100">
                        {mod.name ?? mod.id}
                      </span>
                      <span className="block truncate text-[11px] text-zinc-500">
                        {mod.id}
                        {mod.pricing ? ` · ${mod.pricing}` : ""}
                      </span>
                    </span>
                    <CapIcons model={mod} />
                    {isActive && <Check size={15} className="shrink-0 text-violet-300" />}
                  </button>
                );
              })}
            </div>

            {/* Manual entry */}
            <div className="flex items-center gap-2 border-t border-white/[0.06] p-3">
              <input
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && manualId.trim()) choose(manualId.trim());
                }}
                placeholder="Manual model ID e.g. anthropic/claude-3.7-sonnet"
                className="glass-inset min-w-0 flex-1 rounded-[10px] px-3 py-2 font-mono text-xs outline-none placeholder:text-zinc-500"
              />
              <button
                onClick={() => manualId.trim() && choose(manualId.trim())}
                disabled={!manualId.trim()}
                className="shrink-0 rounded-[8px] bg-violet-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-violet-500 disabled:opacity-40"
              >
                Use
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// ─── Top bar ─────────────────────────────────────────────────────────────────
export function TopBar() {
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const activeProviderId = useStore((s) => s.activeProviderId);
  const activeModelId = useStore((s) => s.activeModelId);
  const modelCache = useStore((s) => s.modelCache);
  const apiKeys = useStore((s) => s.apiKeys);
  const customEndpoints = useStore((s) => s.customEndpoints);
  const modelPickerOpen = useStore((s) => s.modelPickerOpen);
  const setModelPickerOpen = useStore((s) => s.setModelPickerOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);

  const models = modelsForProvider(activeProviderId, modelCache);
  const activeModel = models.find((mm) => mm.id === activeModelId);
  const resolved = resolveProvider(activeProviderId, useStore.getState());
  const keyReady = hasKeyFor(activeProviderId, { apiKeys, customEndpoints });
  const family = detectFamily(activeModelId);

  return (
    <header className="pointer-events-none sticky top-0 z-30 flex items-start gap-2 px-3 pt-3 sm:px-4">
      <div className="pointer-events-auto relative flex min-w-0 items-center gap-2">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="glass flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-zinc-400 transition hover:text-zinc-100"
          title="Toggle sidebar"
        >
          <PanelLeft size={16} />
        </button>

        {/* Model switcher: model name is the primary element; provider is secondary */}
        <button
          onClick={() => setModelPickerOpen(!modelPickerOpen)}
          className="glass flex max-w-[min(70vw,420px)] items-center gap-2.5 rounded-[10px] py-1.5 pl-2.5 pr-2 text-left transition hover:border-white/[0.12]"
        >
          <BrandIcon family={family} size={20} modelId={activeModelId} />
          <span className="min-w-0 leading-tight">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-medium tracking-tight text-zinc-50">
                {activeModel?.name ?? activeModelId}
              </span>
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", keyReady ? "bg-emerald-400" : "bg-amber-400")} title={keyReady ? "Key configured" : "No key configured"} />
            </span>
            <span className="block truncate text-[11px] text-zinc-500">
              {resolved?.name}
              {resolved?.isRouter ? " · router" : ""}
              {activeModel?.contextLength ? ` · ${formatContext(activeModel.contextLength)}` : ""}
            </span>
          </span>
          <ChevronDown size={15} className={cn("shrink-0 text-zinc-500 transition-transform", modelPickerOpen && "rotate-180")} />
        </button>

        <ModelPicker />
      </div>

      <div className="pointer-events-auto ml-auto flex items-center gap-2">
        <button
          onClick={() => setSettingsOpen(true, "providers")}
          className="glass hidden items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] text-zinc-300 transition hover:text-zinc-50 sm:inline-flex"
        >
          <KeyRound size={14} className="text-zinc-400" />
          API Keys
          <span className={cn("h-1.5 w-1.5 rounded-full", keyReady ? "bg-emerald-400" : "bg-amber-400")} />
        </button>
        <button
          onClick={() => setSettingsOpen(true, "providers")}
          className="glass flex h-9 w-9 items-center justify-center rounded-[10px] text-zinc-300 sm:hidden"
          aria-label="API keys and settings"
        >
          <KeyRound size={15} />
        </button>
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="glass flex h-9 w-9 items-center justify-center rounded-[10px] text-zinc-400 transition hover:text-zinc-100"
          title={theme === "dark" ? "Light mode" : "Dark mode"}
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
