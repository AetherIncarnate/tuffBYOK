import type { ModelInfo } from "./types";
import { isFreeModel } from "./models/detect";

/**
 * USD pricing resolution + response cost estimation.
 *
 * Resolution order:
 *  1. Live catalog prices (`ModelInfo.priceInputPer1M` — OpenRouter etc.
 *     expose per-token pricing on `/models`).
 *  2. Bundled list-price table below (USD per 1M tokens) for the major
 *     first-party APIs.
 *  3. models.dev remote index (https://models.dev/api.json), lazily
 *     fetched once, distilled to id → [in, out] and cached in
 *     localStorage for a week — covers the long tail of models.
 *
 * Every figure is an estimate from public list pricing: actual bills
 * can differ (prompt caching, batch discounts, router markups,
 * reasoning-token rates, image inputs…). UI copy says "≈" for a reason.
 */

export interface ModelPricing {
  inputPer1M: number;
  outputPer1M: number;
}

export interface CostEstimate {
  /** estimated USD cost; undefined when no pricing source knows the model */
  usd?: number;
  free: boolean;
  source: "catalog" | "curated" | "models.dev" | "free" | "unknown";
}

type Priced = [number, number, number?]; // [inputPer1M, outputPer1M, contextTokens?]

/** Bundled list prices, USD per 1M tokens, keyed by normalized model id. */
const CURATED: Record<string, Priced> = {
  // OpenAI
  "gpt-5": [1.25, 10],
  "gpt-5-mini": [0.25, 2],
  "gpt-5-nano": [0.05, 0.4],
  "gpt-4-1": [2, 8],
  "gpt-4-1-mini": [0.4, 1.6],
  "gpt-4-1-nano": [0.1, 0.4],
  "gpt-4o": [2.5, 10],
  "gpt-4o-mini": [0.15, 0.6],
  "chatgpt-4o": [5, 15],
  "gpt-4-turbo": [10, 30],
  "gpt-4": [30, 60],
  "gpt-3-5-turbo": [0.5, 1.5],
  o1: [15, 60],
  "o1-mini": [1.1, 4.4],
  o3: [2, 8],
  "o3-mini": [1.1, 4.4],
  "o4-mini": [1.1, 4.4],
  // Anthropic
  "claude-opus-4-1": [15, 75],
  "claude-opus-4": [15, 75],
  "claude-sonnet-4-5": [3, 15],
  "claude-sonnet-4": [3, 15],
  "claude-3-7-sonnet": [3, 15],
  "claude-3-5-sonnet": [3, 15],
  "claude-haiku-4-5": [1, 5],
  "claude-3-5-haiku": [0.8, 4],
  "claude-3-opus": [15, 75],
  "claude-3-haiku": [0.25, 1.25],
  // Google (dots normalize to dashes: gemini-2.5-pro → gemini-2-5-pro)
  "gemini-2-5-pro": [1.25, 10],
  "gemini-2-5-flash": [0.3, 2.5],
  "gemini-2-5-flash-lite": [0.1, 0.4],
  "gemini-2-0-flash": [0.1, 0.4],
  "gemini-2-0-flash-lite": [0.075, 0.3],
  "gemini-1-5-pro": [1.25, 5],
  "gemini-1-5-flash": [0.075, 0.3],
  "gemini-1-5-flash-8b": [0.0375, 0.15],
  // xAI
  "grok-4": [3, 15],
  "grok-3": [3, 15],
  "grok-3-mini": [0.3, 0.5],
  "grok-2": [2, 10],
  "grok-2-mini": [0.2, 0.2],
  // DeepSeek
  "deepseek-chat": [0.27, 1.1],
  "deepseek-reasoner": [0.55, 2.19],
  "deepseek-r1": [0.55, 2.19],
  "deepseek-v3": [0.27, 1.1],
  // Mistral
  "mistral-large": [2, 6],
  "mistral-medium": [0.4, 2],
  "mistral-small": [0.2, 0.6],
  codestral: [0.3, 0.9],
};

/** Normalize any provider/router model id to a bare comparable key. */
export function normalizeModelKey(modelId: string): string {
  if (typeof modelId !== "string") return "";
  let id = modelId.toLowerCase();
  id = id.split("/").pop() ?? id; // strip router prefix (openai/, anthropic/, …)
  id = id.replace(/:[a-z0-9-]+$/i, ""); // strip :free / :nitro / …
  id = id.replace(/-latest$/, "");
  id = id.replace(/\./g, "-"); // 3.7 → 3-7, 2.5 → 2-5
  return id;
}

function longestPrefixMatch(
  table: Record<string, Priced>,
  key: string,
): Priced | undefined {
  let best: string | undefined;
  for (const k of Object.keys(table)) {
    if (key === k || (key.startsWith(k) && key.charAt(k.length) === "-")) {
      if (!best || k.length > best.length) best = k;
    }
  }
  return best ? table[best] : undefined;
}

function curatedPricing(key: string): ModelPricing | undefined {
  const hit = longestPrefixMatch(CURATED, key);
  return hit ? { inputPer1M: hit[0], outputPer1M: hit[1] } : undefined;
}

// ─── models.dev remote index ─────────────────────────────────────────────────

const REMOTE_KEY = "tuffbyok-pricing-v2";
const REMOTE_TTL_MS = 7 * 24 * 3600 * 1000;

/** Our provider ids → models.dev provider ids (best effort; bare-id fallback covers the rest). */
const PROVIDER_HINTS: Record<string, string> = {
  openai: "openai",
  anthropic: "anthropic",
  gemini: "google",
  xai: "xai",
  deepseek: "deepseek",
  mistral: "mistral",
  groq: "groq",
  openrouter: "openrouter",
  cerebras: "cerebras",
  sambanova: "sambanova",
  ollama: "ollama",
  huggingface: "huggingface",
};

interface RemoteIndex {
  byProvider: Record<string, Priced>;
  bare: Record<string, Priced>;
}

let remoteCache: RemoteIndex | null = null;
let remoteInflight: Promise<void> | null = null;

/** Kick off (once) the models.dev fetch + cache load. Fire-and-forget. */
export function ensureRemotePricing(): void {
  if (remoteCache || remoteInflight) return;
  remoteInflight = (async () => {
    try {
      try {
        const raw = localStorage.getItem(REMOTE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { at?: number; index?: RemoteIndex };
          if (parsed.at && Date.now() - parsed.at < REMOTE_TTL_MS && parsed.index) {
            remoteCache = parsed.index;
            return;
          }
        }
      } catch {
        /* cache unreadable — fall through to fetch */
      }
      const res = await fetch("https://models.dev/api.json");
      if (!res.ok) return;
      const json = (await res.json()) as Record<
        string,
        { models?: Record<string, { cost?: { input?: number; output?: number } }> }
      >;
      const byProvider: Record<string, Priced> = {};
      const bare: Record<string, Priced> = {};
      for (const [providerId, pdata] of Object.entries(json)) {
        for (const [rawId, m] of Object.entries(pdata?.models ?? {})) {
          const inp = m?.cost?.input;
          const out = m?.cost?.output;
          if (typeof inp !== "number" || typeof out !== "number") continue;
          const ctxRaw = (m as { limit?: { context?: number } })?.limit?.context;
          const ctx = typeof ctxRaw === "number" ? ctxRaw : undefined;
          const key = normalizeModelKey(rawId);
          if (!key) continue;
          byProvider[`${providerId}/${key}`] = [inp, out, ctx];
          if (!(key in bare)) bare[key] = [inp, out, ctx];
        }
      }
      remoteCache = { byProvider, bare };
      try {
        localStorage.setItem(
          REMOTE_KEY,
          JSON.stringify({ at: Date.now(), index: remoteCache }),
        );
      } catch {
        /* quota exceeded — in-memory copy still serves this session */
      }
    } catch {
      /* offline / CORS — curated table still applies */
    } finally {
      remoteInflight = null;
    }
  })();
}

function remotePricing(key: string, providerId?: string): ModelPricing | undefined {
  if (!remoteCache || !key) return undefined;
  const hint = providerId ? PROVIDER_HINTS[providerId] : undefined;
  if (hint) {
    const hit = remoteCache.byProvider[`${hint}/${key}`];
    if (hit) return { inputPer1M: hit[0], outputPer1M: hit[1] };
  }
  const hit = longestPrefixMatch(remoteCache.bare, key);
  return hit ? { inputPer1M: hit[0], outputPer1M: hit[1] } : undefined;
}

/** Context-window size from the models.dev index, when loaded. */
export function remoteContextFor(modelId: string, providerId?: string): number | undefined {
  if (!remoteCache) return undefined;
  const key = normalizeModelKey(modelId);
  if (!key) return undefined;
  const hint = providerId ? PROVIDER_HINTS[providerId] : undefined;
  if (hint) {
    const hit = remoteCache.byProvider[`${hint}/${key}`];
    if (hit && typeof hit[2] === "number") return hit[2];
  }
  const hit = longestPrefixMatch(remoteCache.bare, key);
  return hit && typeof hit[2] === "number" ? hit[2] : undefined;
}

// ─── Resolution + estimation ─────────────────────────────────────────────────

interface Resolved {
  pricing: ModelPricing;
  source: CostEstimate["source"];
}

function resolvePricingSourced(args: {
  modelId: string;
  providerId?: string;
  model?: ModelInfo;
}): Resolved | undefined {
  const { modelId, providerId, model } = args;
  if (
    model &&
    typeof model.priceInputPer1M === "number" &&
    typeof model.priceOutputPer1M === "number"
  ) {
    return {
      pricing: { inputPer1M: model.priceInputPer1M, outputPer1M: model.priceOutputPer1M },
      source: "catalog",
    };
  }
  const key = normalizeModelKey(modelId);
  const curated = curatedPricing(key);
  if (curated) return { pricing: curated, source: "curated" };
  const remote = remotePricing(key, providerId);
  if (remote) return { pricing: remote, source: "models.dev" };
  return undefined;
}

export function resolvePricing(args: {
  modelId: string;
  providerId?: string;
  model?: ModelInfo;
}): ModelPricing | undefined {
  return resolvePricingSourced(args)?.pricing;
}

/** Estimate the USD cost of one response from token counts. */
export function estimateCostUsd(args: {
  modelId: string;
  providerId?: string;
  model?: ModelInfo;
  promptTokens: number;
  completionTokens: number;
}): CostEstimate {
  const { modelId, providerId, model, promptTokens, completionTokens } = args;
  const freeModel = model ?? { id: modelId };
  if (isFreeModel(freeModel)) return { usd: 0, free: true, source: "free" };

  const resolved = resolvePricingSourced({ modelId, providerId, model });
  if (!resolved) {
    ensureRemotePricing(); // maybe the remote index knows it next time
    return { free: false, source: "unknown" };
  }
  const usd =
    (resolved.pricing.inputPer1M * promptTokens +
      resolved.pricing.outputPer1M * completionTokens) /
    1_000_000;
  return {
    usd,
    free: resolved.pricing.inputPer1M === 0 && resolved.pricing.outputPer1M === 0,
    source: resolved.source,
  };
}

/** Rough token estimate used when a provider reports no usage. */
export function estimateTokens(text: string): number {
  return Math.max(0, Math.ceil((text?.length ?? 0) / 4));
}

/** Compact USD formatting for estimated costs ($0.0042, $0.048, $1.23…). */
export function formatUsd(n: number): string {
  if (!Number.isFinite(n)) return "";
  if (n === 0) return "$0";
  if (n < 0.01) return "$" + parseFloat(n.toFixed(n < 0.001 ? 6 : 4));
  if (n < 1) return "$" + parseFloat(n.toFixed(4));
  return "$" + n.toFixed(2);
}

export function formatTokenCount(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}
