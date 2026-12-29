"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain,
  Copy,
  Check,
  ChevronDown,
  Eye,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Moon,
  Music,
  PanelLeft,
  TriangleAlert,
  Plus,
  RefreshCw,
  Search,
  Star,
  Sun,
  Video,
  Zap,
} from "lucide-react";
import { useStore } from "@/store/useStore";
import { allProviderIds, getProviderDef, isLocalProvider, modelsForProvider, providerDisplayName, resolveProvider } from "@/lib/providers/registry";
import { isProviderVisible } from "@/lib/providers/visibility";
import type { ModelInfo } from "@/lib/types";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { AuthButton } from "@/components/AuthButton";
import { detectFamily, formatContext, isAudioOutputModel, isFreeModel, isFastModel, isImageModel, isVideoModel, parseParamBillions } from "@/lib/models/detect";
import { errorStatKey, isErrorMarked } from "@/lib/models/errorStats";
import { cn } from "@/lib/utils/cn";
import { remoteContextFor, resolvePricing } from "@/lib/pricing";

export function hasKeyFor(providerId: string, state: {
  apiKeys: Record<string, string>;
  secondaryApiKeys?: Record<string, string>;
  customEndpoints: { id: string; baseUrl: string }[];
}): boolean {
  if (providerId.startsWith("custom:")) {
    return state.customEndpoints.some((e) => e.id === providerId.slice(7) && !!e.baseUrl);
  }
  const def = getProviderDef(providerId);
  if (def && !def.requiresKey) return true;
  return !!state.apiKeys[providerId] || !!state.secondaryApiKeys?.[providerId];
}

/** Restrained capability indicators for picker rows — small neutral glyphs, not rainbow pills. */
function CapIcons({ model }: { model?: ModelInfo }) {
  if (!model) return null;
  return (
    <span className="flex shrink-0 items-center gap-2 text-zinc-500">
      {isFreeModel(model) && (
        <span title="Free model" className="font-mono text-[10px] font-medium uppercase tracking-wide text-emerald-300">
          Free
        </span>
      )}
      {isAudioOutputModel(model.id) && (
        <span title="Audio output model" className="inline-flex items-center">
          <Music size={12} className="text-violet-300" />
        </span>
      )}
      {isImageModel(model.id) && (
        <span title="Image generation model" className="inline-flex items-center">
          <ImageIcon size={12} className="text-violet-300" />
        </span>
      )}
      {isVideoModel(model.id) && (
        <span title="Video generation model" className="inline-flex items-center">
          <Video size={12} className="text-violet-300" />
        </span>
      )}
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
const ALL_SCOPE = "__all__";

interface PickerEntry {
  providerId: string;
  model: ModelInfo;
  key: string;
}

function entryContext(e: PickerEntry): number | undefined {
  return e.model.contextLength ?? remoteContextFor(e.model.id, e.providerId);
}

function entryPrice(e: PickerEntry): number | undefined {
  return resolvePricing({ modelId: e.model.id, providerId: e.providerId, model: e.model })
    ?.inputPer1M;
}

function entrySize(e: PickerEntry): number | undefined {
  return parseParamBillions(e.model.id, e.model.name);
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<[string, string]>;
}) {
  const active = value !== "any" && value !== "default";
  return (
    <label className="inline-flex shrink-0 items-center gap-1.5">
      <span className="text-[11px] text-zinc-500">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "rounded-[8px] border px-2 py-1.5 text-xs outline-none [color-scheme:dark]",
          active
            ? "border-violet-400/30 bg-violet-500/[0.12] text-zinc-100"
            : "border-white/[0.08] bg-white/[0.03] text-zinc-300",
        )}
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function ModelPicker({ anchorRef }: { anchorRef: { current: HTMLDivElement | null } }) {
  const open = useStore((s) => s.modelPickerOpen);
  const setOpen = useStore((s) => s.setModelPickerOpen);
  const hideUnconfiguredProviders = useStore((s) => s.hideUnconfiguredProviders);
  const hideLocalProviders = useStore((s) => s.hideLocalProviders);
  const hiddenProviderIds = useStore((s) => s.hiddenProviderIds);
  const favoriteModels = useStore((s) => s.favoriteModels);
  const favoriteProviderIds = useStore((s) => s.favoriteProviderIds);
  const modelErrorStats = useStore((s) => s.modelErrorStats);
  const toggleFavoriteModel = useStore((s) => s.toggleFavoriteModel);
  const toggleFavoriteProvider = useStore((s) => s.toggleFavoriteProvider);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const activeProviderId = useStore((s) => s.activeProviderId);
  const activeModelId = useStore((s) => s.activeModelId);
  const setActiveModel = useStore((s) => s.setActiveModel);
  const pushRecent = useStore((s) => s.pushRecent);
  const fetchModels = useStore((s) => s.fetchModels);
  const modelCache = useStore((s) => s.modelCache);
  const apiKeys = useStore((s) => s.apiKeys);
  const secondaryApiKeys = useStore((s) => s.secondaryApiKeys);
  const customEndpoints = useStore((s) => s.customEndpoints);
  const recentModels = useStore((s) => s.recentModels);

  const [scope, setScope] = useState<string>(activeProviderId);
  const [query, setQuery] = useState("");
  const [priceFilter, setPriceFilter] = useState<string>("any"); // any | free | 1 | 3 | 10 (input $/1M)
  const [ctxFilter, setCtxFilter] = useState<string>("any"); // any | min context tokens
  const [sizeFilter, setSizeFilter] = useState<string>("any"); // any | s | m | l | xl
  const [sortMode, setSortMode] = useState<string>("default");
  const freeOnly = priceFilter === "free";
  const filtersActive =
    priceFilter !== "any" || ctxFilter !== "any" || sizeFilter !== "any" || sortMode !== "default";
  const [manualId, setManualId] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(
    null,
  );

  // Position the panel fixed under the trigger button, clamped to the
  // viewport so it never overflows the right edge or runs past the
  // bottom (the old absolute panel squished/clipped on narrow screens
  // and whenever the button was not near the left edge).
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      const vv = window.visualViewport;
      const vw = vv?.width ?? window.innerWidth;
      const vh = vv?.height ?? window.innerHeight;
      const width = Math.min(560, vw - 16);
      const top = r ? r.bottom + 8 : 64;
      const left = r ? Math.min(Math.max(8, r.left), Math.max(8, vw - width - 8)) : 8;
      // Never slide under the composer: reserve its current height so the
      // last model rows stay visible on short/tablet viewports.
      const composerEl = document.getElementById("composer-bar");
      const reserve = composerEl ? composerEl.getBoundingClientRect().height + 12 : 124;
      const maxHeight = Math.max(240, Math.min(760, vh - top - reserve));
      setPos({ left, top, width, maxHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    // Re-measure whenever the composer grows/shrinks (attachments,
    // warnings, rotation) so the panel never ends up behind it.
    const composerEl = document.getElementById("composer-bar");
    const ro =
      composerEl && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    if (ro && composerEl) ro.observe(composerEl);
    return () => {
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [open, anchorRef]);

  const providerIds = useMemo(() => {
    const st = useStore.getState();
    const prefs = {
      hideUnconfigured: hideUnconfiguredProviders,
      hideLocal: hideLocalProviders,
      hiddenIds: hiddenProviderIds,
    };
    const visible = allProviderIds(st).filter((pid) =>
      isProviderVisible(pid, prefs, {
        hasKey: hasKeyFor(pid, { apiKeys, secondaryApiKeys, customEndpoints }),
        isLocal: isLocalProvider(pid, customEndpoints),
      }),
    );
    // Favourited providers pin to the front, keeping relative order.
    return [
      ...visible.filter((pid) => favoriteProviderIds.includes(pid)),
      ...visible.filter((pid) => !favoriteProviderIds.includes(pid)),
    ];
  }, [hideUnconfiguredProviders, hideLocalProviders, hiddenProviderIds, favoriteProviderIds, apiKeys, secondaryApiKeys, customEndpoints]);
  const hiddenCount = Math.max(
    0,
    allProviderIds(useStore.getState()).length - providerIds.length,
  );

  // Reset scope/highlight each time the picker opens (falling back to
  // All providers when the active provider is currently hidden)
  useEffect(() => {
    if (open) {
      setScope(providerIds.includes(activeProviderId) ? activeProviderId : ALL_SCOPE);
      setQuery("");
      setHighlight(0);
    }
  }, [open, activeProviderId, providerIds]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const isAll = scope === ALL_SCOPE;

  const scopedEntries = useMemo<PickerEntry[]>(() => {
    if (isAll) {
      return providerIds.flatMap((pid) =>
        modelsForProvider(pid, modelCache).map((model) => ({
          providerId: pid,
          model,
          key: `${pid}:${model.id}`,
        })),
      );
    }
    return modelsForProvider(scope, modelCache).map((model) => ({
      providerId: scope,
      model,
      key: `${scope}:${model.id}`,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAll, scope, modelCache, providerIds.join(",")]);

  const freeCount = useMemo(
    () => scopedEntries.filter((e) => isFreeModel(e.model)).length,
    [scopedEntries],
  );

  const sortedEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const minCtx = ctxFilter === "any" ? undefined : Number(ctxFilter);
    const maxPrice =
      priceFilter === "any" || priceFilter === "free" ? undefined : Number(priceFilter);
    const filtered = scopedEntries.filter((e) => {
      if (freeOnly && !isFreeModel(e.model)) return false;
      if (maxPrice !== undefined) {
        const p = entryPrice(e);
        if (p === undefined || p > maxPrice) return false;
      }
      if (minCtx !== undefined) {
        const c = entryContext(e);
        if (c === undefined || c < minCtx) return false;
      }
      if (sizeFilter !== "any") {
        const s = entrySize(e);
        if (s === undefined) return false;
        if (sizeFilter === "s" && s > 10) return false;
        if (sizeFilter === "m" && (s <= 10 || s > 35)) return false;
        if (sizeFilter === "l" && (s <= 35 || s > 100)) return false;
        if (sizeFilter === "xl" && s <= 100) return false;
      }
      if (!q) return true;
      const providerName = providerDisplayName(e.providerId, useStore.getState()).toLowerCase();
      return (
        e.model.id.toLowerCase().includes(q) ||
        e.model.name?.toLowerCase().includes(q) ||
        providerName.includes(q)
      );
    });
    if (sortMode === "default") return filtered;
    if (sortMode === "name") {
      return [...filtered].sort((a, b) => a.model.id.localeCompare(b.model.id));
    }
    const dir = sortMode.endsWith("-desc") ? -1 : 1;
    const val = (e: PickerEntry): number | undefined =>
      sortMode.startsWith("price") ? entryPrice(e) : entryContext(e);
    return [...filtered].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (va === undefined && vb === undefined) return 0;
      if (va === undefined) return 1; // unknowns always last
      if (vb === undefined) return -1;
      return (va - vb) * dir;
    });
  }, [scopedEntries, query, freeOnly, priceFilter, ctxFilter, sizeFilter, sortMode]);

  // Favourited models always float to the top of the filtered/sorted
  // list, preserving the underlying order within each group.
  const mainEntries = useMemo(() => {
    if (favoriteModels.length === 0) return sortedEntries;
    const isFav = (e: PickerEntry) =>
      favoriteModels.some((f) => f.providerId === e.providerId && f.modelId === e.model.id);
    return [
      ...sortedEntries.filter(isFav),
      ...sortedEntries.filter((e) => !isFav(e)),
    ];
  }, [sortedEntries, favoriteModels]);

  const recentEntries = useMemo<PickerEntry[]>(() => {
    if (query.trim() || filtersActive) return [];
    const seen = new Set<string>();
    const out: PickerEntry[] = [];
    for (const r of recentModels) {
      if (!isAll && r.providerId !== scope) continue;
      if (seen.has(`${r.providerId}:${r.modelId}`)) continue;
      seen.add(`${r.providerId}:${r.modelId}`);
      const found = modelsForProvider(r.providerId, modelCache).find((m) => m.id === r.modelId);
      if (found) out.push({ providerId: r.providerId, model: found, key: `recent:${r.providerId}:${r.modelId}` });
      else out.push({ providerId: r.providerId, model: { id: r.modelId }, key: `recent:${r.providerId}:${r.modelId}` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentModels, query, filtersActive, isAll, scope, modelCache]);

  const favoriteEntries = useMemo<PickerEntry[]>(() => {
    if (query.trim() || filtersActive) return [];
    const seen = new Set<string>();
    const out: PickerEntry[] = [];
    for (const f of favoriteModels) {
      if (!isAll && f.providerId !== scope) continue;
      const k = `${f.providerId}:${f.modelId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const found = modelsForProvider(f.providerId, modelCache).find((m) => m.id === f.modelId);
      if (found) out.push({ providerId: f.providerId, model: found, key: `fav:${k}` });
      else out.push({ providerId: f.providerId, model: { id: f.modelId }, key: `fav:${k}` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favoriteModels, query, filtersActive, isAll, scope, modelCache]);

  const flat = useMemo(
    () => [...favoriteEntries, ...recentEntries, ...mainEntries],
    [favoriteEntries, recentEntries, mainEntries],
  );

  // Keep the active provider chip visible in the horizontally
  // scrollable chip row when the picker opens.
  useEffect(() => {
    if (!open) return;
    const container = chipsRef.current;
    if (!container) return;
    const chip = container.querySelector<HTMLElement>(`[data-scope="${scope}"]`);
    if (!chip) return;
    container.scrollTo({
      left: Math.max(0, chip.offsetLeft - (container.clientWidth - chip.clientWidth) / 2),
      behavior: "smooth",
    });
  }, [open, scope]);

  // Focus the search box only for precise pointers (mouse/trackpad).
  // On touch screens, opening the picker would otherwise immediately
  // pop up the on-screen keyboard and cover half the list.
  useEffect(() => {
    if (!open) return;
    if (window.matchMedia("(pointer: fine)").matches) {
      searchRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    setHighlight(0);
  }, [query, scope, priceFilter, ctxFilter, sizeFilter, sortMode]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-flat-index="${highlight}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  const keyReady = hasKeyFor(isAll ? activeProviderId : scope, { apiKeys, secondaryApiKeys, customEndpoints });
  const resolvedScopeName = isAll ? "all providers" : (resolveProvider(scope, useStore.getState())?.name ?? scope);

  const sync = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      if (isAll) {
        const ids = providerIds.filter((pid) => hasKeyFor(pid, { apiKeys, secondaryApiKeys, customEndpoints }));
        if (ids.length === 0) throw new Error("No providers with a key configured — add a key in Settings first.");
        const results = await Promise.allSettled(ids.map((id) => fetchModels(id)));
        const ok = results.filter((r) => r.status === "fulfilled").length;
        if (ok === 0) throw new Error("Sync failed for all providers — check keys/endpoints.");
        if (ok < ids.length) setSyncError(`${ok}/${ids.length} providers synced — the rest failed (check keys).`);
      } else {
        await fetchModels(scope);
      }
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : "Sync failed. Check your key / endpoint.");
    } finally {
      setSyncing(false);
    }
  };

  const choose = (providerId: string, modelId: string) => {
    setActiveModel(providerId, modelId);
    pushRecent(providerId, modelId);
    setOpen(false);
  };

  const copyId = async (e: React.MouseEvent, modelId: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(modelId);
      setCopiedId(modelId);
      setTimeout(() => setCopiedId(null), 1400);
    } catch {
      /* clipboard unavailable */
    }
  };

  const baseUrlForProvider = (pid: string) =>
    getProviderDef(pid)?.baseUrl ??
    customEndpoints.find((c) => `custom:${c.id}` === pid)?.baseUrl;

  const renderRow = (entry: PickerEntry, flatIndex: number) => {
    const mod = entry.model;
    const isActive = entry.providerId === activeProviderId && mod.id === activeModelId;
    const isFav = favoriteModels.some(
      (f) => f.providerId === entry.providerId && f.modelId === mod.id,
    );
    const errStat = modelErrorStats[errorStatKey(entry.providerId, mod.id)];
    const errorMarked = isErrorMarked(errStat);
    const isHighlighted = flatIndex === highlight;
    return (
      <button
        key={entry.key}
        data-flat-index={flatIndex}
        onClick={() => choose(entry.providerId, mod.id)}
        onMouseEnter={() => setHighlight(flatIndex)}
        className={cn(
          "flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition",
          isActive ? "bg-violet-500/[0.10]" : isHighlighted ? "bg-white/[0.05]" : "hover:bg-white/[0.04]",
        )}
      >
        <BrandIcon
          family={detectFamily(mod.id)}
          size={20}
          modelId={mod.id}
          providerId={entry.providerId}
          providerBaseUrl={baseUrlForProvider(entry.providerId)}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-zinc-100">
            {mod.name ?? mod.id}
          </span>
          <span className="block truncate text-[11px] text-zinc-500">
            {isAll ? `${providerDisplayName(entry.providerId, useStore.getState())} · ` : ""}
            {mod.id}
            {mod.pricing ? ` · ${mod.pricing}` : ""}
          </span>
        </span>
        <CapIcons model={mod} />
        {errorMarked && errStat && (
          <span
            title={`Failed ${errStat.consecutive} times in a row — last error: ${errStat.lastError ?? "unknown"}`}
            className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-red-300"
          >
            <TriangleAlert size={12} />
            {errStat.consecutive} errors
          </span>
        )}
        <span
          role="button"
          tabIndex={-1}
          title={isFav ? "Remove from favourites" : "Add to favourites — show first"}
          aria-label={isFav ? "Remove from favourites" : "Add to favourites"}
          aria-pressed={isFav}
          onClick={(e) => {
            e.stopPropagation();
            toggleFavoriteModel(entry.providerId, mod.id);
          }}
          className="shrink-0 rounded-[6px] p-1 transition hover:bg-white/[0.08]"
        >
          <Star size={13} className={isFav ? "fill-amber-300 text-amber-300" : "text-zinc-500"} />
        </span>
        <span
          role="button"
          tabIndex={-1}
          title="Copy model ID"
          onClick={(e) => void copyId(e, mod.id)}
          className="shrink-0 rounded-[6px] p-1 text-zinc-500 transition hover:bg-white/[0.08] hover:text-zinc-200"
        >
          {copiedId === mod.id ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
        </span>
        {isActive && <Check size={15} className="shrink-0 text-violet-300" />}
      </button>
    );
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
            className="glass-strong fixed left-2 right-2 top-16 z-50 flex max-h-[min(72dvh,760px)] select-none flex-col overflow-hidden rounded-[14px] [-webkit-touch-callout:none]"
            style={
              pos
                ? { left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight, right: "auto" }
                : undefined
            }
          >
            {/* Scope selector */}
            <div className="border-b border-white/[0.06] p-3">
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Provider / Router
                </p>
                {hiddenCount > 0 && (
                  <button
                    onClick={() => {
                      setOpen(false);
                      setSettingsOpen(true, "providers");
                    }}
                    className="text-[11px] text-zinc-500 transition hover:text-zinc-200"
                    title="Some providers are hidden in the picker — manage in Settings"
                  >
                    {hiddenCount} hidden · manage
                  </button>
                )}
              </div>
              <div
                ref={chipsRef}
                className="relative flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <button
                  data-scope={ALL_SCOPE}
                  onClick={() => setScope(ALL_SCOPE)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-xs transition",
                    isAll
                      ? "border-violet-400/30 bg-violet-500/[0.12] text-zinc-50"
                      : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200",
                  )}
                >
                  All providers
                </button>
                {providerIds.map((pid) => {
                  const name = providerDisplayName(pid, useStore.getState());
                  const ready = hasKeyFor(pid, { apiKeys, secondaryApiKeys, customEndpoints });
                  const isActive = pid === scope;
                  const isFavProvider = favoriteProviderIds.includes(pid);
                  return (
                    <button
                      key={pid}
                      data-scope={pid}
                      onClick={() => setScope(pid)}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-xs transition",
                        isActive
                          ? "border-violet-400/30 bg-violet-500/[0.12] text-zinc-50"
                          : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200",
                      )}
                    >
                      <span className={cn("h-1.5 w-1.5 rounded-full", ready ? "bg-emerald-400" : "bg-amber-400")} />
                      {name}
                      <span
                        role="button"
                        tabIndex={-1}
                        title={isFavProvider ? "Unfavourite provider" : "Favourite provider — pin first"}
                        aria-label={isFavProvider ? "Unfavourite provider" : "Favourite provider"}
                        aria-pressed={isFavProvider}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavoriteProvider(pid);
                        }}
                        className="rounded-[4px] p-0.5"
                      >
                        <Star
                          size={11}
                          className={isFavProvider ? "fill-amber-300 text-amber-300" : "text-zinc-500"}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
              {!isAll && !keyReady && (
                <button
                  onClick={() => {
                    setOpen(false);
                    setSettingsOpen(true, "providers");
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-amber-300 hover:text-amber-200"
                >
                  <KeyRound size={13} /> No key configured for {resolvedScopeName} — add one
                </button>
              )}
            </div>

            {/* Search + free filter + sync */}
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2.5">
              <div className="glass-inset flex min-w-0 flex-1 items-center gap-2 rounded-[10px] px-3 py-2">
                <Search size={14} className="shrink-0 text-zinc-500" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setHighlight((h) => Math.min(h + 1, Math.max(0, flat.length - 1)));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setHighlight((h) => Math.max(h - 1, 0));
                    } else if (e.key === "Enter") {
                      const entry = flat[highlight];
                      if (entry) choose(entry.providerId, entry.model.id);
                    }
                  }}
                  placeholder={
                    isAll
                      ? `Search ${scopedEntries.length} models across providers…`
                      : `Search ${scopedEntries.length} models…`
                  }
                  className="w-full bg-transparent text-sm outline-none placeholder:text-zinc-500"
                  ref={searchRef}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>
              <button
                onClick={() => setPriceFilter((v) => (v === "free" ? "any" : "free"))}
                aria-pressed={freeOnly}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 py-2 text-xs transition",
                  freeOnly
                    ? "border-emerald-300/30 bg-emerald-400/[0.12] text-emerald-200"
                    : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200",
                )}
                title="Show only free models"
              >
                Free{freeCount > 0 ? ` · ${freeCount}` : ""}
              </button>
              <button
                onClick={() => void sync()}
                disabled={syncing}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-xs text-zinc-300 transition hover:bg-white/[0.07] disabled:opacity-50"
                title={isAll ? "Sync model catalogs for all keyed providers" : "Sync live model catalog"}
              >
                {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                {isAll ? "Sync all" : "Sync"}
              </button>
            </div>
            {/* Context / size / price filters + sort */}
            <div className="flex items-center gap-2 overflow-x-auto border-b border-white/[0.06] px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <FilterSelect
                label="Context"
                value={ctxFilter}
                onChange={setCtxFilter}
                options={[
                  ["any", "Any context"],
                  ["8192", "≥ 8K"],
                  ["32768", "≥ 32K"],
                  ["131072", "≥ 128K"],
                  ["262144", "≥ 256K"],
                  ["1000000", "1M+"],
                ]}
              />
              <FilterSelect
                label="Size"
                value={sizeFilter}
                onChange={setSizeFilter}
                options={[
                  ["any", "Any size"],
                  ["s", "≤ 10B"],
                  ["m", "10–35B"],
                  ["l", "35–100B"],
                  ["xl", "100B+"],
                ]}
              />
              <FilterSelect
                label="Price"
                value={priceFilter}
                onChange={setPriceFilter}
                options={[
                  ["any", "Any price"],
                  ["free", "Free only"],
                  ["1", "≤ $1/1M in"],
                  ["3", "≤ $3/1M in"],
                  ["10", "≤ $10/1M in"],
                ]}
              />
              <FilterSelect
                label="Sort"
                value={sortMode}
                onChange={setSortMode}
                options={[
                  ["default", "Recommended"],
                  ["price-asc", "Price ↑ cheapest"],
                  ["price-desc", "Price ↓ priciest"],
                  ["ctx-desc", "Context ↓ largest"],
                  ["ctx-asc", "Context ↑ smallest"],
                  ["name", "Name A–Z"],
                ]}
              />
              {filtersActive && (
                <button
                  onClick={() => {
                    setPriceFilter("any");
                    setCtxFilter("any");
                    setSizeFilter("any");
                    setSortMode("default");
                  }}
                  className="shrink-0 rounded-[8px] px-2 py-1.5 text-xs text-zinc-500 transition hover:text-zinc-200"
                >
                  Reset
                </button>
              )}
            </div>
            {syncError && (
              <p className="border-b border-red-400/20 bg-red-400/[0.06] px-4 py-2 text-xs text-red-200">
                {syncError}
              </p>
            )}

            {/* Model list */}
            <div
              ref={listRef}
              className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-1.5 [-webkit-overflow-scrolling:touch]"
            >
              {flat.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-zinc-500">
                  {filtersActive
                    ? "No models match these filters. Try widening them or hitting Sync."
                    : freeOnly
                      ? "No free models in this scope yet — hit Sync to load catalogs."
                      : "No models match. Try Sync, clear the search, or enter a model ID below."}
                </p>
              )}
              {favoriteEntries.length > 0 && (
                <>
                  <p className="px-2.5 pb-1 pt-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                    Favourites
                  </p>
                  {favoriteEntries.map((entry, i) => renderRow(entry, i))}
                </>
              )}
              {recentEntries.length > 0 && (
                <>
                  <p className="px-2.5 pb-1 pt-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                    Recent
                  </p>
                  {recentEntries.map((entry, i) => renderRow(entry, favoriteEntries.length + i))}
                </>
              )}
              {mainEntries.map((entry, i) =>
                renderRow(entry, favoriteEntries.length + recentEntries.length + i),
              )}
            </div>

            {/* Manual entry */}
            <div className="flex items-center gap-2 border-t border-white/[0.06] p-3">
              <input
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && manualId.trim()) {
                    choose(isAll ? activeProviderId : scope, manualId.trim());
                  }
                }}
                placeholder="Manual model ID e.g. anthropic/claude-3.7-sonnet"
                className="glass-inset min-w-0 flex-1 rounded-[10px] px-3 py-2 font-mono text-xs outline-none placeholder:text-zinc-500"
              />
              <button
                onClick={() => manualId.trim() && choose(isAll ? activeProviderId : scope, manualId.trim())}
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
  const secondaryApiKeys = useStore((s) => s.secondaryApiKeys);
  const customEndpoints = useStore((s) => s.customEndpoints);
  const modelPickerOpen = useStore((s) => s.modelPickerOpen);
  const setModelPickerOpen = useStore((s) => s.setModelPickerOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const theme = useStore((s) => s.theme);
  const newThread = useStore((s) => s.newThread);
  const setTheme = useStore((s) => s.setTheme);
  const anchorRef = useRef<HTMLDivElement>(null);

  const models = modelsForProvider(activeProviderId, modelCache);
  const activeModel = models.find((mm) => mm.id === activeModelId);
  const resolved = resolveProvider(activeProviderId, useStore.getState());
  const keyReady = hasKeyFor(activeProviderId, { apiKeys, secondaryApiKeys, customEndpoints });
  const family = detectFamily(activeModelId);

  return (
    <header className="pointer-events-none sticky top-0 z-40 flex items-start gap-2 px-3 pt-3 sm:px-4">
      <div ref={anchorRef} className="pointer-events-auto relative flex min-w-0 items-center gap-2">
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
          <BrandIcon
            family={family}
            size={20}
            modelId={activeModelId}
            providerId={activeProviderId}
            providerBaseUrl={resolved?.baseUrl}
          />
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

        <ModelPicker anchorRef={anchorRef} />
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
          onClick={() => void newThread()}
          className="glass flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-zinc-300 transition hover:text-zinc-50"
          title="New chat (⌘K)"
          aria-label="New chat"
        >
          <Plus size={16} />
        </button>
        <AuthButton />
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
