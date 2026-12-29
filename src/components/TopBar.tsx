"use client";

import { useMemo, useState } from "react";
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
import { PROVIDERS, allProviderIds, getProviderDef, modelsForProvider, providerDisplayName, resolveProvider } from "@/lib/providers/registry";
import type { ModelInfo } from "@/lib/types";
import { BrandIcon, RouterBadge } from "@/lib/icons/BrandIcon";
import { capabilityPills, detectFamily, formatContext, isFastModel } from "@/lib/models/detect";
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

function ModelPills({ model }: { model?: ModelInfo }) {
  if (!model) return null;
  const pills = capabilityPills(model);
  return (
    <>
      {model.reasoning && (
        <span className="inline-flex items-center gap-1 rounded-full border border-violet-300/25 bg-violet-400/10 px-2 py-0.5 text-[10px] font-medium text-violet-200">
          <Brain size={10} /> Reasoning
        </span>
      )}
      {model.vision && (
        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
          <Eye size={10} /> Vision
        </span>
      )}
      {pills
        .filter((p) => p !== "Reasoning" && p !== "Vision")
        .map((p) => (
          <span
            key={p}
            className="rounded-full border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-300"
          >
            {p}
          </span>
        ))}
      {isFastModel(model.id) && (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
          <Zap size={10} /> Fast
        </span>
      )}
    </>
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

  const [query, setQuery] = useState("");
  const [manualId, setManualId] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const settings = { apiKeys, customEndpoints, proxyByProvider: useStore.getState().proxyByProvider };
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
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="glass-strong absolute left-0 top-[calc(100%+10px)] z-50 flex max-h-[min(70vh,560px)] w-[min(92vw,440px)] flex-col overflow-hidden rounded-3xl"
          >
            {/* Provider selector */}
            <div className="border-b border-white/[0.07] p-3">
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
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
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs transition",
                        isActive
                          ? "border-indigo-300/40 bg-indigo-400/15 text-indigo-100"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]",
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
            <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-2.5">
              <div className="glass-inset flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-2">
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
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-2.5 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-50"
                title="Sync live model catalog"
              >
                {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                Sync
              </button>
            </div>
            {syncError && (
              <p className="border-b border-red-400/20 bg-red-400/[0.07] px-4 py-2 text-xs text-red-200">
                {syncError}
              </p>
            )}

            {/* Model list */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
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
                      "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition",
                      isActive ? "bg-indigo-400/[0.14]" : "hover:bg-white/[0.05]",
                    )}
                  >
                    <BrandIcon family={detectFamily(mod.id)} size={19} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-zinc-100">
                        {mod.name ?? mod.id}
                      </span>
                      <span className="block truncate text-[11px] text-zinc-500">
                        {mod.id}
                        {mod.contextLength ? ` · ${formatContext(mod.contextLength)}` : ""}
                        {mod.pricing ? ` · ${mod.pricing}` : ""}
                      </span>
                    </span>
                    <ModelPills model={mod} />
                    {isActive && <Check size={16} className="shrink-0 text-indigo-300" />}
                  </button>
                );
              })}
            </div>

            {/* Manual entry */}
            <div className="flex items-center gap-2 border-t border-white/[0.07] p-3">
              <input
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && manualId.trim()) choose(manualId.trim());
                }}
                placeholder="Manual model ID e.g. anthropic/claude-3.7-sonnet"
                className="glass-inset min-w-0 flex-1 rounded-xl px-3 py-2 font-mono text-xs outline-none placeholder:text-zinc-500"
              />
              <button
                onClick={() => manualId.trim() && choose(manualId.trim())}
                disabled={!manualId.trim()}
                className="shrink-0 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:opacity-40"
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
  const isRouter = resolved?.isRouter;
  const family = detectFamily(activeModelId);

  return (
    <header className="pointer-events-none sticky top-0 z-30 flex items-start gap-2 px-3 pt-3 sm:px-5">
      <div className="pointer-events-auto relative flex min-w-0 items-center gap-2">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="glass flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-zinc-300 transition hover:bg-white/[0.08]"
          title="Toggle sidebar"
        >
          <PanelLeft size={17} />
        </button>

        {/* Provider & model switcher pill */}
        <button
          onClick={() => setModelPickerOpen(!modelPickerOpen)}
          className="glass flex max-w-[min(72vw,520px)] items-center gap-2.5 rounded-2xl py-2 pl-3 pr-2.5 text-left transition hover:bg-white/[0.07]"
        >
          <BrandIcon family={family} size={20} />
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-zinc-50">
                {activeModel?.name ?? activeModelId}
              </span>
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", keyReady ? "bg-emerald-400" : "bg-amber-400")} title={keyReady ? "Key configured" : "No key configured"} />
            </span>
            <span className="block truncate text-[11px] text-zinc-500">
              {resolved?.name} · {activeModelId}
            </span>
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 md:flex">
            <ModelPills model={activeModel} />
            {isRouter && <RouterBadge label={resolved?.name ?? "Router"} />}
          </span>
          <ChevronDown size={16} className={cn("shrink-0 text-zinc-400 transition-transform", modelPickerOpen && "rotate-180")} />
        </button>

        <ModelPicker />
      </div>

      <div className="pointer-events-auto ml-auto flex items-center gap-2">
        <button
          onClick={() => setSettingsOpen(true, "providers")}
          className="glass hidden items-center gap-2 rounded-2xl px-3.5 py-2.5 text-[13px] font-medium text-zinc-200 transition hover:bg-white/[0.07] sm:inline-flex"
        >
          <KeyRound size={15} className="text-amber-300" />
          API Keys &amp; Routers
          <span className={cn("h-1.5 w-1.5 rounded-full", keyReady ? "bg-emerald-400" : "bg-amber-400")} />
        </button>
        <button
          onClick={() => setSettingsOpen(true, "providers")}
          className="glass flex h-10 w-10 items-center justify-center rounded-2xl text-zinc-300 sm:hidden"
          aria-label="API keys and settings"
        >
          <KeyRound size={16} className="text-amber-300" />
        </button>
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="glass flex h-10 w-10 items-center justify-center rounded-2xl text-zinc-300 transition hover:bg-white/[0.08]"
          title={theme === "dark" ? "Light mode" : "Dark mode"}
        >
          {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </header>
  );
}
