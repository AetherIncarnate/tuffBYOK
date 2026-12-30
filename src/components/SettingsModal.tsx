"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Brain,
  Camera,
  Check,
  CircleUserRound,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Download,
  Eraser,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Loader2,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { useStore, type CloudProvider } from "@/store/useStore";
import { classifyError } from "@/lib/errors";
import { balanceSupported, fetchProviderBalance, formatBalance } from "@/lib/balance";
import { resolveProvider } from "@/lib/providers/registry";
import { getProviderDef } from "@/lib/providers/registry";
import { PROVIDERS, customProviderId } from "@/lib/providers/registry";
import type { CustomEndpoint, Persona } from "@/lib/types";
import { uid } from "@/lib/types";
import { storage } from "@/lib/storage/indexedDb";
import { serializeBackup, parseBackup, downloadBackup } from "@/lib/storage/backup";
import {
  backupToCloud,
  buildSettingsSnapshot,
  cloudConnected,
  cloudDisconnect,
  effectiveGoogleClientId,
  effectiveMicrosoftClientId,
  GOOGLE_CLIENT_ID_ENV,
  MICROSOFT_CLIENT_ID_ENV,
  restoreFromCloud,
} from "@/lib/cloud/cloudBackup";
import { formatTokenCount, formatUsd } from "@/lib/pricing";
import { googleAccountEmail, googleConnect } from "@/lib/cloud/googleDrive";
import { signOut, signOutEverywhere } from "@/lib/supabase/client";
import {
  clearCustomAvatar,
  deleteAccount,
  fileToAvatarDataUrl,
  setCustomAvatar,
  updateDisplayName,
} from "@/lib/supabase/profile";
import {
  getSyncStatus,
  loadSyncPrefs,
  saveSyncPrefs,
  subscribeSyncStatus,
  syncNow,
  type SyncPrefs,
} from "@/lib/supabase/sync";
import { useProfile } from "@/lib/supabase/useProfile";
import { SignInModal } from "@/components/SignInModal";
import { MS_CONNECTED_FLAG, MS_ERROR_FLAG, startOneDriveConnect } from "@/lib/cloud/oneDrive";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { detectFamily } from "@/lib/models/detect";
import { cn } from "@/lib/utils/cn";

const TABS = [
  { id: "providers", label: "Providers & Routers", icon: <KeyRound size={15} /> },
  { id: "preferences", label: "Preferences", icon: <SlidersHorizontal size={15} /> },
  { id: "personas", label: "Personas", icon: <UserRound size={15} /> },
  { id: "data", label: "Data & Backup", icon: <Database size={15} /> },
  { id: "account", label: "Account", icon: <CircleUserRound size={15} /> },
] as const;

const PROVIDER_FAMILY: Record<string, ReturnType<typeof detectFamily>> = {
  openai: "openai",
  anthropic: "anthropic",
  gemini: "google",
  xai: "xai",
  deepseek: "deepseek",
  groq: "groq",
  mistral: "mistral",
  ollama: "ollama",
  openrouter: "openrouter",
  literouter: "literouter",
  linkapi: "linkapi",
  pollinations: "pollinations",
  kilo: "kilo",
  huggingface: "huggingface",
  cerebras: "cerebras",
  sambanova: "sambanova",
  github: "github",
  arena: "arena",
  aihubmix: "aihubmix",
  nvidia: "nvidia",
  requesty: "requesty",
  vercel: "vercel",
  cloudflare: "cloudflare",
  dashscope: "dashscope",
  siliconflow: "siliconflow",
  together: "together",
  fireworks: "fireworks",
  deepinfra: "deepinfra",
  nebius: "nebius",
  chutes: "chutes",
  aimlapi: "aimlapi",
  novita: "novita",
  replicate: "replicate",
};

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full border transition",
        checked ? "border-white/30 bg-white/[0.22]" : "border-white/15 bg-white/[0.08]",
      )}
    >
      {label && <span className="sr-only">{label}</span>}
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 500, damping: 34 }}
        className={cn(
          "absolute top-1/2 h-4.5 w-4.5 -translate-y-1/2 rounded-full bg-white shadow",
          checked ? "right-1 left-auto" : "left-1",
        )}
        style={{ width: 18, height: 18 }}
      />
    </button>
  );
}

function KeyInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="glass-inset flex items-center gap-1 rounded-[10px] px-2.5">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "sk-…"}
        autoComplete="off"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent py-2 font-mono text-[13px] text-zinc-100 outline-none placeholder:text-zinc-600"
      />
      <button onClick={() => setShow((v) => !v)} className="shrink-0 p-1 text-zinc-500 hover:text-zinc-200" title={show ? "Hide" : "Show"}>
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

// ─── Providers tab ───────────────────────────────────────────────────────────
function PickerVisibilityCard() {
  const hideUnconfiguredProviders = useStore((s) => s.hideUnconfiguredProviders);
  const hideLocalProviders = useStore((s) => s.hideLocalProviders);
  const setHideUnconfiguredProviders = useStore((s) => s.setHideUnconfiguredProviders);
  const setHideLocalProviders = useStore((s) => s.setHideLocalProviders);
  const hiddenProviderIds = useStore((s) => s.hiddenProviderIds);
  return (
    <div className="glass-strong mb-3 rounded-[14px] p-4">
      <h4 className="text-sm font-semibold text-zinc-50">Model picker visibility</h4>
      <p className="mt-1 text-[13px] leading-snug text-zinc-400">
        Choose which providers show up in the model picker provider list. This page always
        shows everything, so anything hidden can be brought back here. Star a provider
        (or a model, in the picker) to pin it first.
      </p>
      <div className="mt-1 divide-y divide-white/[0.05]">
        <SyncToggle
          label="Hide providers without a key"
          description="Providers with no API key yet disappear from the picker (their models too)."
          checked={hideUnconfiguredProviders}
          onChange={setHideUnconfiguredProviders}
        />
        <SyncToggle
          label="Hide local providers"
          description="Ollama and custom endpoints pointing at localhost / 127.0.0.1."
          checked={hideLocalProviders}
          onChange={setHideLocalProviders}
        />
      </div>
      <p className="mt-1 text-[12px] text-zinc-500">
        {hiddenProviderIds.length === 0
          ? "No providers hidden individually."
          : `${hiddenProviderIds.length} ${hiddenProviderIds.length === 1 ? "provider" : "providers"} hidden individually — toggle the eye button on its card below.`}
      </p>
    </div>
  );
}

function ProviderCards() {
  const apiKeys = useStore((s) => s.apiKeys);
  const setApiKey = useStore((s) => s.setApiKey);
  const proxyByProvider = useStore((s) => s.proxyByProvider);
  const setProxy = useStore((s) => s.setProxy);
  const fetchModels = useStore((s) => s.fetchModels);
  const modelCache = useStore((s) => s.modelCache);
  const hiddenProviderIds = useStore((s) => s.hiddenProviderIds);
  const toggleProviderHidden = useStore((s) => s.toggleProviderHidden);
  const favoriteProviderIds = useStore((s) => s.favoriteProviderIds);
  const toggleFavoriteProvider = useStore((s) => s.toggleFavoriteProvider);
  const secondaryApiKeys = useStore((s) => s.secondaryApiKeys);
  const setSecondaryApiKey = useStore((s) => s.setSecondaryApiKey);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<Record<string, string>>({});
  const [syncFailed, setSyncFailed] = useState<Record<string, boolean>>({});
  const [balanceMsg, setBalanceMsg] = useState<Record<string, string>>({});
  const [balanceFailed, setBalanceFailed] = useState<Record<string, boolean>>({});
  const [balanceBusyId, setBalanceBusyId] = useState<string | null>(null);

  const sync = async (id: string) => {
    setSyncingId(id);
    try {
      const models = await fetchModels(id);
      const def = getProviderDef(id);
      const needsKey = !!(def?.requiresKey || def?.keyOptional);
      setSyncMsg((m) => ({
        ...m,
        [id]: needsKey
          ? `Key works \u2014 ${models.length} models accessible`
          : `Connection works \u2014 ${models.length} models accessible`,
      }));
      setSyncFailed((m) => ({ ...m, [id]: false }));
    } catch (e) {
      const err = classifyError(e, {
        providerId: id,
        providerName: getProviderDef(id)?.name ?? id,
      });
      const detail = err.message.split("\n")[0];
      setSyncMsg((m) => ({
        ...m,
        [id]: detail && detail !== err.title ? `${err.title}: ${detail}` : err.title,
      }));
      setSyncFailed((m) => ({ ...m, [id]: true }));
    } finally {
      setSyncingId(null);
    }
  };

  const checkBalance = async (id: string) => {
    setBalanceBusyId(id);
    try {
      const provider = resolveProvider(id, useStore.getState());
      if (!provider) throw new Error("Provider not configured");
      const b = await fetchProviderBalance(provider);
      setBalanceMsg((m) => ({ ...m, [id]: formatBalance(b) }));
      setBalanceFailed((m) => ({ ...m, [id]: false }));
    } catch (e) {
      const err = classifyError(e, {
        providerId: id,
        providerName: getProviderDef(id)?.name ?? id,
      });
      const detail = err.message.split("\n")[0];
      setBalanceMsg((m) => ({
        ...m,
        [id]: detail && detail !== err.title ? `${err.title}: ${detail}` : err.title,
      }));
      setBalanceFailed((m) => ({ ...m, [id]: true }));
    } finally {
      setBalanceBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {PROVIDERS.map((p) => {
        const key = apiKeys[p.id] ?? "";
        const secondaryKey = secondaryApiKeys[p.id] ?? "";
        const ready = p.requiresKey ? !!(key || secondaryKey) : true;
        const isHidden = hiddenProviderIds.includes(p.id);
        const isFav = favoriteProviderIds.includes(p.id);
        return (
          <div
            key={p.id}
            className={cn("glass-inset rounded-[14px] p-4 transition-opacity", isHidden && "opacity-55")}
          >
            <div className="flex items-start gap-3">
              <div className="glass-inset flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]">
                <BrandIcon
                  family={PROVIDER_FAMILY[p.id] ?? detectFamily(p.id)}
                  size={21}
                  providerId={p.id}
                  providerBaseUrl={p.baseUrl}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-zinc-100">{p.name}</p>
                  {!ready && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="No API key yet" />}
                  {p.isRouter && (
                    <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">
                      Router
                    </span>
                  )}
                  {modelCache[p.id] && (
                    <span className="text-[11px] text-zinc-500">{modelCache[p.id].length} models synced</span>
                  )}
                </div>
                <p className="mt-0.5 text-xs leading-5 text-zinc-500">{p.blurb}</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-600">{p.baseUrl}</p>
              </div>
              <button
                onClick={() => toggleFavoriteProvider(p.id)}
                className="shrink-0 rounded-[8px] p-1.5 text-zinc-500 transition hover:bg-white/[0.07] hover:text-zinc-100"
                title={
                  isFav ? "Unfavourite provider" : "Favourite provider — pin first in the model picker"
                }
                aria-label={isFav ? `Unfavourite ${p.name}` : `Favourite ${p.name}`}
                aria-pressed={isFav}
              >
                <Star size={15} className={isFav ? "fill-amber-300 text-amber-300" : undefined} />
              </button>
              <button
                onClick={() => toggleProviderHidden(p.id)}
                className="shrink-0 rounded-[8px] p-1.5 text-zinc-500 transition hover:bg-white/[0.07] hover:text-zinc-100"
                title={isHidden ? "Show in model picker" : "Hide in model picker"}
                aria-label={isHidden ? `Show ${p.name} in model picker` : `Hide ${p.name} in model picker`}
                aria-pressed={isHidden}
              >
                {isHidden ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              {p.requiresKey || p.keyOptional ? (
                <div className="flex flex-1 flex-col gap-2">
                  <KeyInput value={key} onChange={(v) => setApiKey(p.id, v)} placeholder={`${p.name} API key`} />
                  <KeyInput
                    value={secondaryKey}
                    onChange={(v) => setSecondaryApiKey(p.id, v)}
                    placeholder={`${p.name} backup API key (optional)`}
                  />
                  <p className="text-[11px] leading-snug text-zinc-600">
                    {p.keyOptional
                      ? "Optional — free (:free) models work without a key; paid models require a signed-in Kilo key. A backup key auto-rotates on failures."
                      : "If the first key fails (auth, quota, rate limit), requests retry once with the backup key and prefer whichever key works."}
                  </p>
                </div>
              ) : (
                <p className="flex-1 text-xs text-zinc-500">No key needed for local Ollama.</p>
              )}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void sync(p.id)}
                  disabled={syncingId === p.id}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 bg-white/[0.05] px-3 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-50"
                >
                  {syncingId === p.id ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  {syncingId === p.id
                    ? "Testing\u2026"
                    : p.requiresKey || p.keyOptional
                      ? "Test key"
                      : "Test connection"}
                </button>
                {balanceSupported(p.id) && (
                  <button
                    onClick={() => void checkBalance(p.id)}
                    disabled={balanceBusyId === p.id}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 bg-white/[0.05] px-3 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-50"
                    title="Check account balance / remaining credits"
                  >
                    {balanceBusyId === p.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Wallet size={13} />
                    )}
                    Balance
                  </button>
                )}
                {p.keyHelpUrl && (
                  <a
                    href={p.keyHelpUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-zinc-200 underline-offset-2 hover:underline"
                  >
                    Get a key
                  </a>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
              <div>
                <p className="text-xs font-medium text-zinc-300">Use Vercel Proxy for CORS</p>
                <p className="text-[11px] text-zinc-500">Route via the stateless /api/proxy (no key logging).</p>
              </div>
              <Toggle checked={!!proxyByProvider[p.id]} onChange={(v) => setProxy(p.id, v)} label="Use proxy" />
            </div>
            {syncMsg[p.id] && (
              <p
                className={cn(
                  "mt-2 text-[11px]",
                  syncFailed[p.id] ? "text-red-300" : "text-zinc-500",
                )}
              >
                {syncMsg[p.id]}
              </p>
            )}
            {balanceMsg[p.id] && (
              <p
                className={cn(
                  "mt-2 text-[11px]",
                  balanceFailed[p.id] ? "text-red-300" : "text-zinc-400",
                )}
              >
                {balanceMsg[p.id]}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function CustomEndpoints() {
  const endpoints = useStore((s) => s.customEndpoints);
  const hiddenProviderIds = useStore((s) => s.hiddenProviderIds);
  const toggleProviderHidden = useStore((s) => s.toggleProviderHidden);
  const favoriteProviderIds = useStore((s) => s.favoriteProviderIds);
  const toggleFavoriteProvider = useStore((s) => s.toggleFavoriteProvider);
  const upsert = useStore((s) => s.upsertCustomEndpoint);
  const remove = useStore((s) => s.deleteCustomEndpoint);
  const fetchModels = useStore((s) => s.fetchModels);
  const [editing, setEditing] = useState<CustomEndpoint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);

  const empty: CustomEndpoint = {
    id: uid(),
    name: "",
    baseUrl: "http://localhost:4000/v1",
    apiKey: "",
    secondaryApiKey: "",
    headers: "",
    useProxy: false,
  };

  const save = () => {
    if (!editing) return;
    if (!editing.baseUrl.trim()) {
      setError("Base URL is required, e.g. http://localhost:4000/v1");
      return;
    }
    if (editing.headers?.trim()) {
      try {
        JSON.parse(editing.headers);
      } catch {
        setError("Custom headers must be valid JSON, e.g. {\"x-api-key\": \"…\"}");
        return;
      }
    }
    setError(null);
    upsert({ ...editing, name: editing.name.trim() || "Custom router" });
    setEditing(null);
  };

  const sync = async (ep: CustomEndpoint) => {
    setSyncing(ep.id);
    try {
      await fetchModels(customProviderId(ep.id));
    } catch {
      /* surfaced in picker */
    } finally {
      setSyncing(null);
    }
  };

  return (
    <div className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Server size={15} className="text-zinc-300" /> Custom routers &amp; endpoints
        </h3>
        <button
          onClick={() => setEditing(empty)}
          className="inline-flex items-center gap-1.5 rounded-[10px] bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-900 transition hover:bg-white"
        >
          <Plus size={13} /> Add endpoint
        </button>
      </div>
      <p className="mb-3 text-xs leading-5 text-zinc-500">
        LiteLLM (<span className="font-mono">http://localhost:4000/v1</span>), Portkey, Cloudflare AI
        Gateway, or any OpenAI-compatible router. Models are auto-fetched from{" "}
        <span className="font-mono">/v1/models</span>.
      </p>

      {endpoints.length === 0 && !editing && (
        <p className="glass-inset rounded-[14px] px-4 py-5 text-center text-[13px] text-zinc-500">
          No custom endpoints yet.
        </p>
      )}

      <div className="flex flex-col gap-3">
        {endpoints.map((ep) => (
          <div
            key={ep.id}
            className={cn(
              "glass-inset rounded-[14px] p-4 transition-opacity",
              hiddenProviderIds.includes(customProviderId(ep.id)) && "opacity-55",
            )}
          >
            <div className="flex items-start gap-3">
              <BrandIcon
                family="generic"
                size={20}
                className="mt-1"
                providerId={customProviderId(ep.id)}
                providerBaseUrl={ep.baseUrl}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-zinc-100">{ep.name}</p>
                <p className="truncate font-mono text-[11px] text-zinc-500">{ep.baseUrl}</p>
                <p className="text-[11px] text-zinc-600">
                  {ep.useProxy ? "via Vercel proxy · " : "direct · "}
                  {ep.apiKey ? "key saved" : "no key"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  onClick={() => toggleFavoriteProvider(customProviderId(ep.id))}
                  className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.08] hover:text-zinc-100"
                  title={
                    favoriteProviderIds.includes(customProviderId(ep.id))
                      ? "Unfavourite provider"
                      : "Favourite provider — pin first in the model picker"
                  }
                  aria-label="Toggle favourite provider"
                  aria-pressed={favoriteProviderIds.includes(customProviderId(ep.id))}
                >
                  <Star
                    size={14}
                    className={
                      favoriteProviderIds.includes(customProviderId(ep.id))
                        ? "fill-amber-300 text-amber-300"
                        : undefined
                    }
                  />
                </button>
                <button
                  onClick={() => toggleProviderHidden(customProviderId(ep.id))}
                  className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.08] hover:text-zinc-100"
                  title={
                    hiddenProviderIds.includes(customProviderId(ep.id))
                      ? "Show in model picker"
                      : "Hide in model picker"
                  }
                  aria-label="Toggle provider visibility in the model picker"
                  aria-pressed={hiddenProviderIds.includes(customProviderId(ep.id))}
                >
                  {hiddenProviderIds.includes(customProviderId(ep.id)) ? (
                    <EyeOff size={14} />
                  ) : (
                    <Eye size={14} />
                  )}
                </button>
                <button
                  onClick={() => void sync(ep)}
                  disabled={syncing === ep.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.1] disabled:opacity-50"
                >
                  {syncing === ep.id ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                  Sync models
                </button>
                <button
                  onClick={() => setEditing({ ...ep })}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.08]"
                >
                  Edit
                </button>
                <button
                  onClick={() => remove(ep.id)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-400/15 hover:text-red-300"
                  title="Delete endpoint"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="glass-strong mt-3 rounded-[14px] p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-500">Name</span>
                <input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="LiteLLM (local)"
                  className="glass-inset w-full rounded-[10px] px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-500">Base URL</span>
                <input
                  value={editing.baseUrl}
                  onChange={(e) => setEditing({ ...editing, baseUrl: e.target.value })}
                  placeholder="http://localhost:4000/v1"
                  spellCheck={false}
                  className="glass-inset w-full rounded-[10px] px-3 py-2 font-mono text-[13px] outline-none"
                />
              </label>
            </div>
            <div className="mt-3">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-500">API key</span>
              <KeyInput value={editing.apiKey} onChange={(v) => setEditing({ ...editing, apiKey: v })} />
            </div>
            <div className="mt-3">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Backup API key (optional)
              </span>
              <KeyInput
                value={editing.secondaryApiKey ?? ""}
                onChange={(v) => setEditing({ ...editing, secondaryApiKey: v })}
              />
              <p className="mt-1 text-[11px] text-zinc-600">
                Auto-rotates when the first key fails (auth, quota, rate limit).
              </p>
            </div>
            <label className="mt-3 block">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Custom headers (JSON, optional)
              </span>
              <textarea
                value={editing.headers ?? ""}
                onChange={(e) => setEditing({ ...editing, headers: e.target.value })}
                placeholder='{"x-portkey-api-key": "…"}'
                rows={2}
                spellCheck={false}
                className="glass-inset w-full resize-none rounded-[10px] px-3 py-2 font-mono text-xs outline-none"
              />
            </label>
            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs text-zinc-400">Use Vercel Proxy for CORS</span>
              <Toggle checked={editing.useProxy} onChange={(v) => setEditing({ ...editing, useProxy: v })} label="Use proxy" />
            </div>
            {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
            <div className="mt-3 flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="rounded-[10px] px-3 py-2 text-xs text-zinc-400 hover:bg-white/[0.06]">
                Cancel
              </button>
              <button onClick={save} className="rounded-[10px] bg-zinc-100 px-4 py-2 text-xs font-medium text-zinc-900 hover:bg-white">
                Save endpoint
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Preferences tab ─────────────────────────────────────────────────────────
function Preferences() {
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const temperature = useStore((s) => s.temperature);
  const setTemperature = useStore((s) => s.setTemperature);
  const thinkingEnabled = useStore((s) => s.thinkingEnabled);
  const setThinkingEnabled = useStore((s) => s.setThinkingEnabled);
  const collapse = useStore((s) => s.collapseThinkingWhenDone);
  const setCollapse = useStore((s) => s.setCollapseThinking);
  const autoTitle = useStore((s) => s.autoTitleEnabled);
  const setAutoTitle = useStore((s) => s.setAutoTitleEnabled);
  const audioReplies = useStore((s) => s.audioReplies);
  const setAudioReplies = useStore((s) => s.setAudioReplies);
  const audioVoice = useStore((s) => s.audioVoice);
  const setAudioVoice = useStore((s) => s.setAudioVoice);

  const rows: Array<{ title: string; desc: string; control: React.ReactNode }> = [
    {
      title: "Appearance",
      desc: "Frosted glass, dark obsidian or crisp light.",
      control: (
        <div className="flex overflow-hidden rounded-[10px] border border-white/12">
          {(["dark", "light"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={cn(
                "px-3.5 py-1.5 text-xs capitalize transition",
                theme === t ? "bg-zinc-100 text-zinc-900" : "bg-white/[0.04] text-zinc-400 hover:text-zinc-100",
              )}
            >
              {t}
            </button>
          ))}
        </div>
      ),
    },
    {
      title: "Topic titles",
      desc: "Name new chats by their topic (e.g. Feasibility of migrating storage) instead of echoing your first message. Renaming a chat manually always wins. Costs one extra tiny request per new chat.",
      control: <Toggle checked={autoTitle} onChange={setAutoTitle} label="Topic titles" />,
    },
    {
      title: "Request thinking / reasoning",
      desc: "Ask models for reasoning tokens (Anthropic extended thinking, OpenRouter reasoning, Gemini thoughts).",
      control: <Toggle checked={thinkingEnabled} onChange={setThinkingEnabled} label="Thinking" />,
    },
    {
      title: "Audio replies (spoken)",
      desc: "Ask the model to reply with audio (OpenAI audio models like gpt-4o-audio-preview). Playback appears inline in the chat.",
      control: (
        <span className="flex items-center gap-2">
          <select
            value={audioVoice}
            onChange={(e) => setAudioVoice(e.target.value)}
            disabled={!audioReplies}
            className="rounded-[8px] border border-white/10 bg-white/[0.05] px-2 py-1.5 text-xs text-zinc-200 outline-none disabled:opacity-40"
            title="Voice"
          >
            {["alloy", "echo", "fable", "onyx", "nova", "shimmer"].map((v) => (
              <option key={v} value={v} className="bg-[#141416]">
                {v}
              </option>
            ))}
          </select>
          <Toggle checked={audioReplies} onChange={setAudioReplies} label="Audio replies" />
        </span>
      ),
    },
    {
      title: "Auto-collapse thought process",
      desc: "Collapse the reasoning card once the answer starts streaming. Always re-openable.",
      control: <Toggle checked={collapse} onChange={setCollapse} label="Auto-collapse" />,
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.title} className="glass-inset flex items-center justify-between gap-4 rounded-[14px] p-4">
          <div>
            <p className="text-sm font-medium text-zinc-100">{r.title}</p>
            <p className="mt-0.5 text-xs leading-5 text-zinc-500">{r.desc}</p>
          </div>
          {r.control}
        </div>
      ))}
      <div className="glass-inset rounded-[14px] p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-zinc-100">Temperature</p>
          <span className="rounded-md bg-white/[0.07] px-2 py-0.5 font-mono text-xs text-zinc-200">{temperature.toFixed(1)}</span>
        </div>
        <p className="mt-0.5 text-xs text-zinc-500">Lower = focused, higher = creative. Some reasoning models ignore this.</p>
        <input
          type="range"
          min={0}
          max={2}
          step={0.1}
          value={temperature}
          onChange={(e) => setTemperature(Number(e.target.value))}
          className="mt-3 w-full accent-zinc-300"
        />
        <div className="flex justify-between text-[11px] text-zinc-600">
          <span>Precise · 0</span>
          <span>Creative · 2</span>
        </div>
      </div>
      <p className="flex items-start gap-2 px-1 text-xs leading-5 text-zinc-500">
        <Brain size={14} className="mt-0.5 shrink-0 text-zinc-200" />
        Thinking is parsed from <span className="font-mono">&lt;think&gt;</span> tags, Anthropic thinking
        blocks, OpenRouter <span className="font-mono">reasoning</span> deltas, and Gemini thought parts —
        all rendered in the frosted “Thought process” card.
      </p>
    </div>
  );
}

// ─── Personas tab ────────────────────────────────────────────────────────────
function PersonasTab() {
  const personas = useStore((s) => s.personas);
  const activePersonaId = useStore((s) => s.activePersonaId);
  const setActivePersona = useStore((s) => s.setActivePersona);
  const upsertPersona = useStore((s) => s.upsertPersona);
  const deletePersona = useStore((s) => s.deletePersona);
  const [draft, setDraft] = useState<Persona | null>(null);

  const save = () => {
    if (!draft || !draft.name.trim()) return;
    upsertPersona({ ...draft, name: draft.name.trim() });
    setDraft(null);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-5 text-zinc-500">
        Personas are system prompts applied to new chats (and the current chat when switched in the composer).
        Edit them here or switch quickly from the composer bar.
      </p>
      {personas.map((p) => (
        <div key={p.id} className="glass-inset rounded-[14px] p-4">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-zinc-100">{p.name}</p>
            {p.id === activePersonaId && (
              <span className="rounded-md bg-white/[0.09] px-1.5 py-0.5 text-[10px] font-medium text-zinc-100">
                active
              </span>
            )}
            <div className="ml-auto flex gap-1.5">
              {p.id !== activePersonaId && (
                <button
                  onClick={() => setActivePersona(p.id)}
                  className="rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.1]"
                >
                  Use
                </button>
              )}
              <button
                onClick={() => setDraft({ ...p })}
                className="rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.08]"
              >
                Edit
              </button>
              {p.id !== "default" && (
                <button
                  onClick={() => deletePersona(p.id)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-400/15 hover:text-red-300"
                  title="Delete persona"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
          <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-zinc-500">
            {p.systemPrompt || "No system prompt — the model uses its own defaults."}
          </p>
        </div>
      ))}

      {draft ? (
        <div className="glass-strong rounded-[14px] p-4">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="Persona name"
            className="glass-inset w-full rounded-[10px] px-3 py-2 text-sm outline-none"
          />
          <textarea
            value={draft.systemPrompt}
            onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
            placeholder="System prompt…"
            rows={4}
            className="glass-inset mt-2.5 w-full resize-none rounded-[10px] px-3 py-2 text-sm leading-6 outline-none"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button onClick={() => setDraft(null)} className="rounded-[10px] px-3 py-2 text-xs text-zinc-400 hover:bg-white/[0.06]">
              Cancel
            </button>
            <button onClick={save} className="rounded-[10px] bg-zinc-100 px-4 py-2 text-xs font-medium text-zinc-900 hover:bg-white">
              Save persona
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setDraft({ id: uid(), name: "", systemPrompt: "" })}
          className="glass-inset flex items-center justify-center gap-2 rounded-[14px] py-3.5 text-sm text-zinc-300 transition hover:bg-white/[0.06]"
        >
          <Plus size={15} /> New persona
        </button>
      )}
    </div>
  );
}

// ─── Account tab (Supabase sign-in) ──────────────────────────────────────────

function SyncToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-[10px] px-1 py-2 text-left"
      aria-pressed={checked}
    >
      <span className="min-w-0">
        <span className="block text-[13px] text-zinc-200">{label}</span>
        <span className="block text-[12px] leading-snug text-zinc-500">{description}</span>
      </span>
      <span
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition",
          checked ? "bg-white/[0.28]" : "bg-white/[0.12]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all",
            checked ? "left-[22px]" : "left-0.5",
          )}
        />
      </span>
    </button>
  );
}

function providerLabel(p: string): string {
  if (p === "github") return "GitHub";
  if (p === "google") return "Google";
  if (p === "email") return "Email";
  return p.charAt(0).toUpperCase() + p.slice(1);
}

function VaultCard() {
  const vaultMode = useStore((s) => s.vaultMode);
  const vaultNeedsPassphrase = useStore((s) => s.vaultNeedsPassphrase);
  const vaultDeviceKeyMissing = useStore((s) => s.vaultDeviceKeyMissing);
  const setupVault = useStore((s) => s.setupVault);
  const switchToDeviceEncryption = useStore((s) => s.switchToDeviceEncryption);
  const lockVault = useStore((s) => s.lockVault);
  const [showForm, setShowForm] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const usingPassphrase = vaultMode === "passphrase";

  const enable = async () => {
    if (pw.length < 8) {
      setMsg("Use at least 8 characters.");
      return;
    }
    if (pw !== pw2) {
      setMsg("Passphrases do not match.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await setupVault(pw);
      setPw("");
      setPw2("");
      setShowForm(false);
      setMsg("Keys re-encrypted with your passphrase.");
    } catch {
      setMsg("WebCrypto unavailable in this browser.");
    }
    setBusy(false);
  };

  const disable = async () => {
    setBusy(true);
    setMsg(null);
    const ok = await switchToDeviceEncryption();
    setMsg(
      ok
        ? "Switched to device-key encryption — no passphrase needed."
        : "Could not switch: unlock the vault first.",
    );
    setBusy(false);
  };

  const status = vaultNeedsPassphrase
    ? "Locked. Your keys are ciphertext-only in this browser's storage until you enter the passphrase; nothing is sent anywhere while locked."
    : usingPassphrase
      ? "Strongest. Keys are encrypted with a key derived from your passphrase (AES-GCM-256, PBKDF2-SHA256 at 600k iterations) and decrypt in memory only, once per session. Nobody with this device, profile or a storage dump can read them without the passphrase."
      : "Keys are encrypted with a random device key held in this browser's IndexedDB (AES-GCM-256), and unlock automatically with no passphrase. That keeps them unreadable in a copied settings value, an exported backup or a localStorage dump — but anyone who can use this browser profile can still decrypt them.";

  return (
    <div className="glass-strong rounded-[14px] p-4">
      <div className="flex items-start justify-between gap-3">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-zinc-50">
          <KeyRound size={15} className="text-zinc-500" />
          Key vault
        </h4>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full border border-white/12 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">
            Recommended
          </span>
          <Toggle
            checked={usingPassphrase || showForm}
            onChange={(v) => {
              setMsg(null);
              if (v) {
                setShowForm(true);
              } else if (usingPassphrase) {
                void disable();
              } else {
                setShowForm(false);
              }
            }}
            label="Passphrase encryption"
          />
        </div>
      </div>
      <p className="mt-1 text-[12px] text-zinc-500">
        Passphrase encryption{usingPassphrase ? " is on" : " is off"} — keys are always encrypted
        at rest either way.
      </p>
      <p className="mt-2 text-[13px] leading-snug text-zinc-400">{status}</p>
      {vaultDeviceKeyMissing && (
        <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-snug text-amber-300/90">
          <ShieldAlert size={13} className="mt-0.5 shrink-0" />
          The device key for the previously stored keys is gone, so that copy cannot be recovered.
          Re-enter your API keys above and they will be encrypted again.
        </p>
      )}
      {showForm && !usingPassphrase && (
        <div className="mt-3 space-y-2">
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="Passphrase (8+ characters)"
            autoComplete="new-password"
            className="w-full rounded-[9px] border border-white/12 bg-black/30 px-2.5 py-2 text-[13px] text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-white/25"
          />
          <input
            type="password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            placeholder="Repeat passphrase"
            autoComplete="new-password"
            className="w-full rounded-[9px] border border-white/12 bg-black/30 px-2.5 py-2 text-[13px] text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-white/25"
          />
          <button
            disabled={busy}
            onClick={() => void enable()}
            className="inline-flex items-center gap-2 rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-zinc-200 transition hover:border-white/[0.14] hover:text-zinc-50 disabled:opacity-50"
          >
            <Lock size={14} className="text-zinc-500" />
            Encrypt with passphrase
          </button>
        </div>
      )}
      {usingPassphrase && !vaultNeedsPassphrase && (
        <button
          disabled={busy}
          onClick={() => lockVault()}
          className="mt-3 inline-flex items-center gap-2 rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-zinc-200 transition hover:border-white/[0.14] hover:text-zinc-50 disabled:opacity-50"
        >
          <Lock size={14} className="text-zinc-500" />
          Lock vault now
        </button>
      )}
      {msg && <p className="mt-2 text-[12px] text-zinc-500">{msg}</p>}
      <p className="mt-2 text-[11px] leading-snug text-zinc-600">
        There is no recovery for a forgotten passphrase — keys would need to be re-entered. Neither
        mode can protect keys from a script running inside this page or from someone using your
        unlocked browser. Chat history is not encrypted and works either way.
      </p>
    </div>
  );
}

function AccountTab() {
  const { user, loading, displayName, avatarUrl } = useProfile();
  const [signInOpen, setSignInOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const [prefs, setPrefs] = useState<SyncPrefs>(() => loadSyncPrefs());
  const [syncStatus, setSyncStatus] = useState(() => getSyncStatus());
  const [syncingNow, setSyncingNow] = useState(false);
  useEffect(() => subscribeSyncStatus(setSyncStatus), []);

  const flash = (msg: string) => {
    setNotice(msg);
    setError(null);
  };
  const fail = (msg: string) => {
    setError(msg);
    setNotice(null);
  };

  async function saveName() {
    const name = nameDraft.trim();
    if (!name) {
      fail("Display name can't be empty.");
      return;
    }
    setSavingName(true);
    const err = await updateDisplayName(name);
    setSavingName(false);
    if (err) fail(err);
    else {
      setEditingName(false);
      flash("Display name updated.");
    }
  }

  async function onAvatarFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      fail("Please choose an image file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      fail("That image is over 10 MB. Please pick a smaller one.");
      return;
    }
    setAvatarBusy(true);
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      await setCustomAvatar(dataUrl);
      flash("Profile picture updated.");
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not process that image.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function removeAvatar() {
    setAvatarBusy(true);
    await clearCustomAvatar();
    setAvatarBusy(false);
    flash("Profile picture removed.");
  }

  async function copyUserId() {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      fail("Copy failed — select the ID and copy it manually.");
    }
  }

  function updatePref(patch: Partial<SyncPrefs>) {
    setPrefs(saveSyncPrefs(patch));
  }

  async function manualSync() {
    if (!user || syncingNow) return;
    setSyncingNow(true);
    await syncNow(user.id);
    setSyncingNow(false);
  }

  async function doDelete() {
    setDeleting(true);
    const result = await deleteAccount();
    setDeleting(false);
    if (result.ok) {
      setConfirmDelete(false);
      setDeleteText("");
      await signOut();
      flash("Account deleted.");
    } else {
      fail(result.error);
    }
  }

  const header = (
    <div>
      <h3 className="text-sm font-semibold text-zinc-50">Account</h3>
      <p className="mt-1 text-[13px] leading-snug text-zinc-400">
        Your Supabase profile — display name, picture, and sign-in security. Chats and API
        keys stay on this device; signing in does not sync them.
      </p>
    </div>
  );

  const banners = (
    <>
      {notice && (
        <p className="rounded-[10px] border border-emerald-300/20 bg-emerald-400/10 px-3 py-2 text-[13px] text-emerald-200">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-[10px] border border-red-300/20 bg-red-400/10 px-3 py-2 text-[13px] leading-snug text-red-200">
          {error}
        </p>
      )}
    </>
  );

  if (loading) {
    return (
      <div className="grid gap-4">
        {header}
        <div className="glass-strong h-28 animate-pulse rounded-[14px]" />
        <div className="glass-strong h-36 animate-pulse rounded-[14px]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="grid gap-4">
        {header}
        {banners}
        <div className="glass-strong rounded-[14px] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-zinc-50">Not signed in</div>
              <div className="text-[12px] leading-snug text-zinc-500">
                Use Google, GitHub, or a magic email link.
              </div>
            </div>
            <button
              onClick={() => setSignInOpen(true)}
              className="inline-flex items-center gap-2 rounded-[10px] bg-zinc-100 px-3.5 py-2 text-[13px] font-medium text-zinc-900 transition hover:bg-white"
            >
              <LogIn size={14} />
              Sign in
            </button>
          </div>
        </div>
        <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
      </div>
    );
  }

  const memberSince = user.created_at
    ? new Date(user.created_at).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";
  const lastSignIn = user.last_sign_in_at
    ? new Date(user.last_sign_in_at).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
  const providers = Array.from(
    new Set((user.identities ?? []).map((i) => i.provider).filter(Boolean)),
  );
  const providerChips =
    providers.length > 0
      ? providers
      : [user.app_metadata?.provider as string | undefined].filter(
          (v): v is string => Boolean(v),
        );
  const initial = (displayName.trim()[0] ?? "?").toUpperCase();
  const mySync = syncStatus.userId === user.id ? syncStatus : null;

  const italicBtn =
    "inline-flex items-center gap-1.5 rounded-[8px] px-2 py-1 text-[12px] text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-100 disabled:opacity-50";

  return (
    <div className="grid gap-4">
      {header}
      {banners}

      {/* Profile */}
      <div className="glass-strong rounded-[14px] p-4">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-zinc-300 to-zinc-500 text-xl font-semibold text-zinc-900">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </div>
          <div className="min-w-0 flex-1">
            {editingName ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveName();
                    if (e.key === "Escape") setEditingName(false);
                  }}
                  placeholder="Display name"
                  maxLength={60}
                  className="w-56 max-w-full rounded-[10px] border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-white/20"
                />
                <button
                  onClick={() => void saveName()}
                  disabled={savingName}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-zinc-100 px-3 py-2 text-[13px] font-medium text-zinc-900 transition hover:bg-white disabled:opacity-50"
                >
                  {savingName && <Loader2 size={13} className="animate-spin" />}
                  Save
                </button>
                <button
                  onClick={() => setEditingName(false)}
                  className="rounded-[10px] px-2.5 py-2 text-[13px] text-zinc-400 transition hover:text-zinc-100"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="truncate text-base font-medium text-zinc-50">
                  {displayName}
                </span>
                <button
                  onClick={() => {
                    setNameDraft(displayName === user.email ? "" : displayName);
                    setEditingName(true);
                  }}
                  className="rounded-[6px] p-1 text-zinc-500 transition hover:bg-white/[0.07] hover:text-zinc-100"
                  title="Edit display name"
                  aria-label="Edit display name"
                >
                  <Pencil size={13} />
                </button>
              </div>
            )}
            <div className="truncate text-[13px] text-zinc-500">{user.email}</div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void onAvatarFile(e)}
              />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={avatarBusy}
                className="inline-flex items-center gap-2 rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-zinc-200 transition hover:border-white/[0.14] hover:text-zinc-50 disabled:opacity-50"
              >
                {avatarBusy ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Camera size={14} className="text-zinc-500" />
                )}
                Change picture
              </button>
              {avatarUrl && (
                <button onClick={() => void removeAvatar()} disabled={avatarBusy} className={italicBtn}>
                  <Trash2 size={13} />
                  Remove picture
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] leading-snug text-zinc-600">
              Square-cropped and resized automatically. Stored on this device and attached to
              your Supabase profile.
            </p>
          </div>
        </div>
      </div>

      {/* Details */}
      <div className="glass-strong rounded-[14px] p-4">
        <h4 className="text-sm font-semibold text-zinc-50">Details</h4>
        <dl className="mt-1 divide-y divide-white/[0.05] text-[13px]">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-zinc-500">Email</dt>
            <dd className="truncate text-zinc-200">{user.email ?? "—"}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-zinc-500">Member since</dt>
            <dd className="text-zinc-200">{memberSince}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-zinc-500">Last sign-in</dt>
            <dd className="text-zinc-200">{lastSignIn}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="shrink-0 text-zinc-500">User ID</dt>
            <dd className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-mono text-[12px] text-zinc-300" title={user.id}>
                {user.id}
              </span>
              <button
                onClick={() => void copyUserId()}
                className="shrink-0 rounded-[6px] p-1 text-zinc-500 transition hover:bg-white/[0.07] hover:text-zinc-100"
                title="Copy user ID"
                aria-label="Copy user ID"
              >
                {copied ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
              </button>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="shrink-0 text-zinc-500">Sign-in providers</dt>
            <dd className="flex flex-wrap justify-end gap-1.5">
              {providerChips.length > 0 ? (
                providerChips.map((p) => (
                  <span
                    key={p}
                    className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-300"
                  >
                    {providerLabel(p)}
                  </span>
                ))
              ) : (
                <span className="text-zinc-400">—</span>
              )}
            </dd>
          </div>
        </dl>
      </div>

      {/* Cross-device sync */}
      <div className="glass-strong rounded-[14px] p-4">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-zinc-50">
          <CloudUpload size={15} className="text-zinc-400" />
          Sync across devices
        </h4>
        <p className="mt-1 text-[13px] leading-snug text-zinc-400">
          Your chats and settings are stored in your Supabase project under your account,
          readable only by you. Sign in on another device and they download automatically —
          the most recent copy wins. Display name and picture already live on your account.
        </p>
        <div className="mt-2 divide-y divide-white/[0.05]">
          <SyncToggle
            label="Auto-sync"
            description="Push changes shortly after they happen and check for newer data from your other devices."
            checked={prefs.autoSync}
            onChange={(v) => updatePref({ autoSync: v })}
          />
          <SyncToggle
            label="Include API keys"
            description="Also sync your provider API keys. They stay in your project under your account only."
            checked={prefs.includeApiKeys}
            onChange={(v) => updatePref({ includeApiKeys: v })}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            onClick={() => void manualSync()}
            disabled={syncingNow || mySync?.state === "syncing"}
            className="inline-flex items-center gap-2 rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-zinc-200 transition hover:border-white/[0.14] hover:text-zinc-50 disabled:opacity-50"
          >
            {syncingNow || mySync?.state === "syncing" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CloudUpload size={14} className="text-zinc-500" />
            )}
            Sync now
          </button>
          <span className="text-[12px] text-zinc-500">
            {mySync?.state === "syncing"
              ? "Syncing…"
              : mySync?.lastSyncedAt
                ? `Last synced ${new Date(mySync.lastSyncedAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}`
                : "Not synced yet"}
          </span>
        </div>
        {mySync?.state === "error" && mySync.error && (
          <p className="mt-3 rounded-[10px] border border-red-300/20 bg-red-400/10 px-3 py-2 text-[13px] leading-snug text-red-200">
            {mySync.error}
          </p>
        )}
      </div>

      <VaultCard />

      {/* Session */}
      <div className="glass-strong rounded-[14px] p-4">
        <h4 className="text-sm font-semibold text-zinc-50">Session</h4>
        <p className="mt-1 text-[13px] leading-snug text-zinc-400">
          Sign out of this browser, or everywhere — “everywhere” invalidates your session on
          all devices and browsers.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={async () => {
              await signOut();
            }}
            className="inline-flex items-center gap-2 rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-zinc-200 transition hover:border-white/[0.14] hover:text-zinc-50"
          >
            <LogOut size={14} className="text-zinc-500" />
            Sign out
          </button>
          <button
            onClick={async () => {
              await signOutEverywhere();
              flash("Signed out everywhere.");
            }}
            className="inline-flex items-center gap-2 rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-zinc-200 transition hover:border-white/[0.14] hover:text-zinc-50"
          >
            <ShieldAlert size={14} className="text-zinc-500" />
            Sign out everywhere
          </button>
        </div>
      </div>

      {/* Danger zone */}
      <div className="rounded-[14px] border border-red-400/20 bg-red-400/[0.04] p-4">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-red-200">
          <ShieldAlert size={15} />
          Danger zone
        </h4>
        <p className="mt-1 text-[13px] leading-snug text-zinc-400">
          Permanently delete your Supabase account. This removes your sign-in identity,
          profile, and sessions. It cannot be undone.
        </p>
        {!confirmDelete ? (
          <button
            onClick={() => {
              setConfirmDelete(true);
              setError(null);
            }}
            className="mt-3 rounded-[10px] border border-red-300/25 px-3 py-2 text-[13px] font-medium text-red-200 transition hover:bg-red-400/10"
          >
            Delete account
          </button>
        ) : (
          <div className="mt-3 grid gap-2">
            <p className="text-[13px] leading-snug text-red-200/90">
              Are you sure? Type <span className="font-mono font-semibold">DELETE</span> below
              to permanently delete your account.
            </p>
            <input
              autoFocus
              value={deleteText}
              onChange={(e) => setDeleteText(e.target.value)}
              placeholder="Type DELETE to confirm"
              className="w-full rounded-[10px] border border-red-300/20 bg-black/25 px-3 py-2.5 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-red-300/40"
            />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setConfirmDelete(false);
                  setDeleteText("");
                }}
                className="rounded-[10px] border border-white/[0.1] px-3 py-2 text-[13px] text-zinc-300 transition hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                onClick={() => void doDelete()}
                disabled={deleteText !== "DELETE" || deleting}
                className="inline-flex items-center gap-2 rounded-[10px] bg-red-500 px-3.5 py-2 text-[13px] font-medium text-white transition hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {deleting && <Loader2 size={14} className="animate-spin" />}
                Delete permanently
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Data & Backup tab ───────────────────────────────────────────────────────
// ─── Cloud backup (experimental) ───────────────────────────────────────────
function CloudBackupCard() {
  const cloudProvider = useStore((s) => s.cloudProvider);
  const setCloudSettings = useStore((s) => s.setCloudSettings);
  const googleClientId = useStore((s) => s.googleDriveClientId);
  const microsoftClientId = useStore((s) => s.microsoftClientId);
  const cloudLastBackupAt = useStore((s) => s.cloudLastBackupAt);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const provider: CloudProvider = cloudProvider ?? "google";
  const clientIdValue = provider === "google" ? googleClientId : microsoftClientId;
  const envClientId = provider === "google" ? GOOGLE_CLIENT_ID_ENV : MICROSOFT_CLIENT_ID_ENV;

  useEffect(() => {
    setConnected(cloudConnected());
    setAccountEmail(googleAccountEmail());
  }, [cloudProvider]);

  useEffect(() => {
    let msg: string | null = null;
    try {
      if (sessionStorage.getItem(MS_CONNECTED_FLAG)) {
        sessionStorage.removeItem(MS_CONNECTED_FLAG);
        msg = "Connected to OneDrive.";
        setConnected(true);
      }
      const err = sessionStorage.getItem(MS_ERROR_FLAG);
      if (err) {
        sessionStorage.removeItem(MS_ERROR_FLAG);
        msg = err;
      }
    } catch {
      /* ignore */
    }
    if (msg) setNotice(msg);
  }, []);

  const doConnect = async () => {
    setCloudSettings({ cloudProvider: provider });
    setBusy("connect");
    setNotice(null);
    try {
      if (provider === "google") {
        await googleConnect(effectiveGoogleClientId());
        setConnected(true);
        setAccountEmail(googleAccountEmail());
        setNotice("Connected to Google Drive.");
      } else {
        // Redirects the whole page to Microsoft sign-in; on return the boot
        // handler in page.tsx completes the exchange and reopens this tab.
        await startOneDriveConnect(effectiveMicrosoftClientId());
        return;
      }
    } catch (e) {
      setConnected(cloudConnected());
      setNotice(e instanceof Error ? e.message : "Connect failed.");
    } finally {
      setBusy(null);
    }
  };

  const doDisconnect = async () => {
    setBusy("disconnect");
    setNotice(null);
    try {
      await cloudDisconnect();
      setConnected(false);
      setAccountEmail(null);
      setNotice("Disconnected — local cloud tokens cleared. Any existing cloud backup file was not deleted.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Disconnect failed.");
    } finally {
      setBusy(null);
    }
  };

  const doBackup = async () => {
    setCloudSettings({ cloudProvider: provider });
    setBusy("backup");
    setNotice(null);
    try {
      const r = await backupToCloud(passphrase || undefined);
      setConnected(cloudConnected());
      setNotice(
        `Cloud backup complete on ${r.provider === "google" ? "Google Drive" : "OneDrive"}${r.encrypted ? " (encrypted)" : " (unencrypted — add a passphrase to protect it)"}.`,
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Cloud backup failed.");
    } finally {
      setBusy(null);
    }
  };

  const doRestore = async () => {
    if (!confirmRestore) {
      setConfirmRestore(true);
      setTimeout(() => setConfirmRestore(false), 4000);
      return;
    }
    setCloudSettings({ cloudProvider: provider });
    setBusy("restore");
    setNotice(null);
    try {
      const r = await restoreFromCloud(passphrase || undefined);
      setConfirmRestore(false);
      setNotice(
        `Restored ${r.threads} chats and ${r.messages} messages from the cloud${r.encrypted ? " (decrypted)" : ""}. Local data was replaced.`,
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Cloud restore failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="glass-inset rounded-[14px] p-4">
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold text-zinc-100">Cloud backup</p>
        <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-200">
          Experimental
        </span>
      </div>
      <p className="mt-1 text-xs leading-5 text-zinc-500">
        Back up chats and settings to the hidden app folder of your Google Drive or OneDrive,
        straight from this browser — no TuffBYOK server is involved. Restoring replaces the
        local chats and settings on this device.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {(["google", "onedrive"] as const).map((p) => (
          <button
            key={p}
            onClick={() => setCloudSettings({ cloudProvider: p })}
            className={cn(
              "rounded-[10px] px-3.5 py-2 text-xs font-medium transition",
              provider === p
                ? "bg-zinc-100 text-zinc-900 hover:bg-white"
                : "border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]",
            )}
          >
            {p === "google" ? "Google Drive" : "OneDrive"}
          </button>
        ))}
        {connected ? (
          <button
            onClick={() => void doDisconnect()}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-40"
          >
            Disconnect
          </button>
        ) : (
          <button
            onClick={() => void doConnect()}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-40"
          >
            {busy === "connect" ? <Loader2 size={14} className="animate-spin" /> : null}
            Connect {provider === "google" ? "Google Drive" : "OneDrive"}
          </button>
        )}
      </div>

      <p className="mt-2 text-xs text-zinc-400">
        {connected ? (
          <span className="text-emerald-300">
            Connected{provider === "google" && accountEmail ? ` as ${accountEmail}` : ""}
          </span>
        ) : (
          "Not connected"
        )}
        {cloudLastBackupAt
          ? ` · last backup ${new Date(cloudLastBackupAt).toLocaleString()}`
          : ""}
      </p>
      {provider === "google" && (
        <p className="mt-1 text-[11px] leading-5 text-zinc-500">
          Connect opens the Google account picker — choose the account that owns this OAuth
          client (or is listed as a test user on its consent screen). Wrong account picked?
          Disconnect and connect again.
        </p>
      )}

      <label className="mt-3 block text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        {provider === "google" ? "Google OAuth client ID" : "Microsoft app (client) ID"}
      </label>
      <div className="mt-1.5">
        <KeyInput
          value={clientIdValue}
          onChange={(v) =>
            setCloudSettings(
              provider === "google" ? { googleDriveClientId: v } : { microsoftClientId: v },
            )
          }
          placeholder={
            envClientId
              ? "Deployment default configured — paste to override"
              : "Paste your OAuth client ID"
          }
        />
      </div>
      {envClientId && !clientIdValue ? (
        <p className="mt-1 text-[11px] text-zinc-500">
          A deployment-provided client ID is configured; leave this empty to use it.
        </p>
      ) : null}

      <label className="mt-3 block text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        Backup passphrase
      </label>
      <div className="mt-1.5">
        <KeyInput
          value={passphrase}
          onChange={setPassphrase}
          placeholder="Optional — recommended; encrypts the backup"
        />
      </div>
      <p className="mt-1 text-[11px] leading-5 text-zinc-500">
        A cloud backup contains chats and API keys. With a passphrase it is AES-256 encrypted
        before upload, and the same passphrase is needed to restore. Passphrases are never
        stored — lose it, and the cloud copy is unrecoverable.
      </p>

      {notice && <p className="mt-2 text-xs text-zinc-200">{notice}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={() => void doBackup()}
          disabled={busy !== null}
          className="inline-flex items-center gap-1.5 rounded-[10px] bg-zinc-100 px-3.5 py-2 text-xs font-medium text-zinc-900 transition hover:bg-white disabled:opacity-40"
        >
          {busy === "backup" ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <CloudUpload size={14} />
          )}
          Backup now
        </button>
        <button
          onClick={() => void doRestore()}
          disabled={busy !== null}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs font-medium transition disabled:opacity-40",
            confirmRestore
              ? "bg-red-500 text-white hover:bg-red-400"
              : "border border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]",
          )}
        >
          {busy === "restore" ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <CloudDownload size={14} />
          )}
          {confirmRestore ? "Click again to replace local data" : "Restore from cloud"}
        </button>
      </div>

      <details className="mt-3 text-xs leading-6 text-zinc-400">
        <summary className="cursor-pointer text-zinc-300">
          Setup steps (bring your own OAuth client)
        </summary>
        {provider === "google" ? (
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              Open <span className="text-zinc-200">console.cloud.google.com</span>, create or
              select a project, and enable the{" "}
              <span className="text-zinc-200">Google Drive API</span> (APIs &amp; Services →
              Library).
            </li>
            <li>
              APIs &amp; Services → Credentials → Create credentials → OAuth client ID ·
              application type <span className="text-zinc-200">Web application</span>.
            </li>
            <li>
              Under <span className="text-zinc-200">Authorized JavaScript origins</span> add{" "}
              <span className="font-mono text-zinc-200">{origin}</span>.
            </li>
            <li>
              Copy the client ID and paste it above. No client secret is needed — backups go
              to Drive&apos;s hidden app folder, readable only by this app.
            </li>
          </ol>
        ) : (
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              Open <span className="text-zinc-200">portal.azure.com</span> → App registrations →
              New registration.
            </li>
            <li>
              Supported account types:{" "}
              <span className="text-zinc-200">
                Personal Microsoft accounts and work or school accounts
              </span>{" "}
              (this is what enables personal OneDrive).
            </li>
            <li>
              Authentication → Add a platform →{" "}
              <span className="text-zinc-200">Single-page application</span> → Redirect URI:{" "}
              <span className="font-mono text-zinc-200">{origin}/</span>
            </li>
            <li>
              No secret or certificate is needed (public PKCE client). Copy the{" "}
              <span className="text-zinc-200">Application (client) ID</span> from the Overview
              page and paste it above. Tokens are then kept on this device, like your API keys.
            </li>
          </ol>
        )}
      </details>
    </div>
  );
}

function DataTab() {
  const wipeAll = useStore((s) => s.wipeAll);
  const deleteEmptyThreads = useStore((s) => s.deleteEmptyThreads);
  const totalSpendUsd = useStore((s) => s.totalSpendUsd);
  const totalPromptTokens = useStore((s) => s.totalPromptTokens);
  const totalCompletionTokens = useStore((s) => s.totalCompletionTokens);
  const resetSpend = useStore((s) => s.resetSpend);
  const budgetWarnUsd = useStore((s) => s.budgetWarnUsd);
  const budgetHardUsd = useStore((s) => s.budgetHardUsd);
  const setBudget = useStore((s) => s.setBudget);
  const [confirmResetSpend, setConfirmResetSpend] = useState(false);
  const applyImportedSettings = useStore((s) => s.applyImportedSettings);
  const refreshThreads = useStore((s) => s.refreshThreads);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const threads = useStore((s) => s.threads);
  const [storageLabel, setStorageLabel] = useState("IndexedDB · local");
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
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    const { threads, messages } = await storage.exportAll();
    downloadBackup(serializeBackup(buildSettingsSnapshot(), threads, messages));
    setNotice(`Exported ${threads.length} chats and ${messages.length} messages. Treat the file as secret — it contains your API keys.`);
  };

  const doImport = async (file: File | null) => {
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      await storage.importAll({ threads: backup.threads, messages: backup.messages });
      applyImportedSettings(backup.settings);
      await refreshThreads();
      const first = backup.threads[0];
      if (first) await useStore.getState().selectThread(first.id);
      setNotice(`Imported ${backup.threads.length} chats and ${backup.messages.length} messages.`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Import failed.");
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="glass-inset rounded-[14px] p-4 text-xs leading-6 text-zinc-400">
        <p className="mb-1 text-sm font-semibold text-zinc-100">Where your data lives</p>
        Chats, messages, attachments and thinking traces are stored in <strong className="text-zinc-200">IndexedDB</strong> on
        this device. API keys, custom endpoints, model choice and preferences live in{" "}
        <strong className="text-zinc-200">localStorage</strong>. Nothing is sent anywhere except the
        provider/router you pick (and the optional CORS proxy, which forwards without storing).
      </div>

      <div className="glass-inset rounded-[14px] p-4">
        <p className="text-sm font-semibold text-zinc-100">Backup</p>
        <p className="mt-1 text-xs leading-5 text-zinc-500">
          Export everything — chats + settings — as one JSON file. The file includes API keys; store it safely.
        </p>
        {notice && <p className="mt-2 text-xs text-zinc-200">{notice}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={() => void doExport()}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-zinc-100 px-3.5 py-2 text-xs font-medium text-zinc-900 transition hover:bg-white"
          >
            <Download size={14} /> Export JSON backup
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.1]"
          >
            <Upload size={14} /> Import backup…
          </button>
          <button
            onClick={async () => {
              const n = await deleteEmptyThreads();
              setNotice(n > 0 ? `Deleted ${n} empty chat${n === 1 ? "" : "s"}.` : "No empty chats found.");
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-xs text-zinc-300 transition hover:bg-white/[0.07]"
          >
            <Trash2 size={14} /> Delete empty chats
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              void doImport(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </div>
        <p className="mt-3 text-[11px] leading-5 text-zinc-500">
          {threads.length} {threads.length === 1 ? "chat" : "chats"} · {storageLabel} · Estimated spend (all chats):{" "}
          <span className="text-zinc-300">≈ {formatUsd(totalSpendUsd)}</span> ·{" "}
          {formatTokenCount(totalPromptTokens)} tok in →{" "}
          {formatTokenCount(totalCompletionTokens)} tok out. Based on public list pricing
          (live catalog → bundled table → models.dev); your actual bill may differ.{" "}
          <button
            onClick={() => {
              if (!confirmResetSpend) {
                setConfirmResetSpend(true);
                setTimeout(() => setConfirmResetSpend(false), 4000);
                return;
              }
              resetSpend();
              setConfirmResetSpend(false);
              setNotice("Spend counters reset (per-message costs on existing replies are unchanged).");
            }}
            className="text-zinc-400 underline decoration-dotted underline-offset-2 hover:text-zinc-200"
          >
            {confirmResetSpend ? "Click again to reset" : "Reset counters"}
          </button>
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-2 border-t border-white/[0.06] pt-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-zinc-400">Soft warning at ($)</span>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder="Off"
              value={budgetWarnUsd || ""}
              onChange={(e) => setBudget(parseFloat(e.target.value) || 0, budgetHardUsd)}
              className="w-28 rounded-[8px] border border-white/12 bg-black/30 px-2.5 py-1.5 text-[13px] text-zinc-100 outline-none focus:border-white/25"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-zinc-400">Hard stop at ($)</span>
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder="Off"
              value={budgetHardUsd || ""}
              onChange={(e) => setBudget(budgetWarnUsd, parseFloat(e.target.value) || 0)}
              className="w-28 rounded-[8px] border border-white/12 bg-black/30 px-2.5 py-1.5 text-[13px] text-zinc-100 outline-none focus:border-white/25"
            />
          </label>
          <p className="max-w-xs text-[11px] leading-snug text-zinc-500">
            0 = off. The hard stop blocks new requests once estimated lifetime spend (since
            last reset) reaches it; the soft warning just shows a banner.
          </p>
        </div>
      </div>

      <CloudBackupCard />

      <div className="rounded-[14px] border border-red-400/20 bg-red-400/[0.05] p-4">
        <p className="text-sm font-semibold text-red-200">Danger zone</p>
        <p className="mt-1 text-xs leading-5 text-zinc-400">
          Delete every chat (IndexedDB) and reset all settings and keys (localStorage) on this device.
        </p>
        <button
          onClick={async () => {
            if (!confirmWipe) {
              setConfirmWipe(true);
              setTimeout(() => setConfirmWipe(false), 4000);
              return;
            }
            await wipeAll();
            setConfirmWipe(false);
            setNotice("All local data wiped.");
          }}
          className={cn(
            "mt-3 inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs font-medium text-white transition",
            confirmWipe ? "bg-red-500 hover:bg-red-400" : "bg-red-400/20 text-red-200 hover:bg-red-400/30",
          )}
        >
          <Eraser size={14} /> {confirmWipe ? "Click again to confirm wipe" : "Wipe all local data"}
        </button>
      </div>
    </div>
  );
}

// ─── Modal shell ─────────────────────────────────────────────────────────────
export function SettingsModal() {
  const open = useStore((s) => s.settingsOpen);
  const setOpen = useStore((s) => s.setSettingsOpen);
  const tab = useStore((s) => s.settingsTab);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-strong flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px]"
          >
            <div className="flex items-center gap-3 border-b border-white/[0.08] px-5 py-4">
              <h2 className="text-base font-semibold text-zinc-50">Settings</h2>
              <span className="hidden rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2 py-0.5 text-[11px] text-emerald-200 sm:inline">
                Stored on this device only
              </span>
              <button
                onClick={() => setOpen(false)}
                className="ml-auto rounded-[10px] p-2 text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-100"
                aria-label="Close settings"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
              <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-white/[0.08] p-3 sm:w-52 sm:flex-col sm:border-b-0 sm:border-r">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => useStore.setState({ settingsTab: t.id })}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] transition",
                      tab === t.id
                        ? "bg-white/[0.09] font-medium text-zinc-50"
                        : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200",
                    )}
                  >
                    {t.icon} {t.label}
                  </button>
                ))}
              </nav>

              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {tab === "providers" && (
                  <>
                    <PickerVisibilityCard />
                    <ProviderCards />
                    <CustomEndpoints />
                  </>
                )}
                {tab === "preferences" && <Preferences />}
                {tab === "personas" && <PersonasTab />}
                {tab === "data" && <DataTab />}
                {tab === "account" && <AccountTab />}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
