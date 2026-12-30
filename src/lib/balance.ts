import type { ResolvedProvider } from "./types";
import { ensureOk, fetchVia } from "./providers/http";
import { ProviderError } from "./errors";

// Account-balance lookups for providers that expose one. Best-effort by
// design: dedicated fetchers where an endpoint is documented (OpenRouter,
// DeepInfra, DeepSeek, Together usage), generic field-sniffing probes for
// the rest (Arena has no documented balance endpoint — dashboard only).
// Everything is fetched on demand (Settings → Balance button) through the
// same proxy-aware path as chat requests; nothing is polled.

export interface ProviderBalance {
  remaining?: number;
  granted?: number;
  used?: number;
  /** ISO-ish currency code when known (USD default; DeepSeek may report CNY). */
  currency?: string;
  detail?: string;
  fetchedAt: number;
}

const BALANCE_PROVIDERS = new Set([
  // dedicated fetchers
  "openrouter",
  "deepinfra",
  "deepseek",
  "together",
  // generic probes (best effort)
  "arena",
  "openai",
  "kilo",
  "novita",
  "aimlapi",
  "literouter",
  "aihubmix",
]);

export function balanceSupported(providerId: string): boolean {
  if (providerId.startsWith("custom:")) return true;
  return BALANCE_PROVIDERS.has(providerId);
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/**
 * Sniff common balance payload shapes (OpenRouter credits, OpenAI legacy
 * credit_grants, DeepSeek balance_infos, generic {balance|credits|…}).
 * Returns null when nothing balance-like is found.
 */
export function parseBalancePayload(
  json: any,
): Omit<ProviderBalance, "fetchedAt"> | null {
  if (!json || typeof json !== "object") return null;

  if (Array.isArray(json.balance_infos) && json.balance_infos.length) {
    const info =
      json.balance_infos.find((b: any) => b?.currency === "USD") ?? json.balance_infos[0];
    const total = num(info?.total_balance);
    if (total !== undefined) {
      const out: Omit<ProviderBalance, "fetchedAt"> = {
        remaining: total,
        currency: typeof info.currency === "string" ? info.currency : undefined,
      };
      const grantedB = num(info.granted_balance);
      const topped = num(info.topped_up_balance);
      if (grantedB !== undefined) out.granted = grantedB;
      if (grantedB !== undefined && topped !== undefined) {
        out.used = Math.max(0, total - grantedB - topped);
      }
      return out;
    }
  }

  const containers: any[] = [json, json.data];
  const pick = (keys: string[]): number | undefined => {
    for (const c of containers) {
      if (!c || typeof c !== "object") continue;
      for (const k of keys) {
        const n = num(c[k]);
        if (n !== undefined) return n;
      }
    }
    return undefined;
  };

  const granted = pick(["total_credits", "total_granted", "granted_balance", "granted"]);
  const used = pick(["total_usage", "total_used", "usage", "used"]);
  let remaining = pick([
    "remaining",
    "balance",
    "total_available",
    "available_balance",
    "credits_remaining",
    "credit_balance",
    "available",
    "total_balance",
  ]);
  if (remaining === undefined && granted !== undefined && used !== undefined) {
    remaining = granted - used;
  }
  if (remaining === undefined && granted === undefined && used === undefined) return null;
  return { remaining, granted, used };
}

function authHeaders(p: ResolvedProvider): Record<string, string> {
  return {
    ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}),
    ...p.extraHeaders,
  };
}

async function getJson(p: ResolvedProvider, url: string): Promise<any> {
  const res = await fetchVia(url, { method: "GET", headers: authHeaders(p) }, p.useProxy);
  await ensureOk(res);
  return res.json();
}

const join = (base: string, path: string) => base.replace(/\/$/, "") + path;

async function openRouterBalance(p: ResolvedProvider): Promise<ProviderBalance> {
  try {
    const j = await getJson(p, join(p.baseUrl, "/credits"));
    const d = j?.data ?? {};
    const granted = num(d.total_credits);
    const used = num(d.total_usage);
    if (granted !== undefined || used !== undefined) {
      return {
        granted,
        used,
        remaining:
          granted !== undefined && used !== undefined ? granted - used : undefined,
        fetchedAt: Date.now(),
      };
    }
    throw new Error("credits payload had no totals");
  } catch {
    // Standard keys get 403 on /credits; /key reports per-key usage/cap.
    const j = await getJson(p, join(p.baseUrl, "/key"));
    const d = j?.data ?? {};
    const used = num(d.usage);
    const limitRemaining = num(d.limit_remaining);
    const limit = num(d.limit);
    return {
      used,
      remaining: limitRemaining,
      granted: limit,
      detail: d.is_free_tier
        ? "free-tier key · per-key usage"
        : "per-key usage (account total needs a management key)",
      fetchedAt: Date.now(),
    };
  }
}

async function deepInfraBalance(p: ResolvedProvider): Promise<ProviderBalance> {
  const origin = new URL(p.baseUrl).origin;
  const j = await getJson(p, `${origin}/payment/checklist?compute_owed=true`);
  // DeepInfra reports credit on hand as a NEGATIVE stripe_balance.
  const bal = num(j?.stripe_balance);
  const remaining = bal !== undefined ? Math.max(0, -bal) : undefined;
  const used = num(j?.recent);
  const detailParts: string[] = [];
  if (j?.suspended === true) detailParts.push("account suspended");
  const lim = j?.limit;
  const limNum =
    num(lim) ??
    (lim && typeof lim === "object" ? num(lim.limit) ?? num(lim.amount) : undefined);
  if (limNum !== undefined) detailParts.push(`spend limit $${limNum}`);
  if (remaining === undefined && used === undefined) {
    throw new ProviderError("DeepInfra checklist had no balance fields", 502);
  }
  return {
    remaining,
    used,
    detail: detailParts.join(" · ") || undefined,
    fetchedAt: Date.now(),
  };
}

async function deepSeekBalance(p: ResolvedProvider): Promise<ProviderBalance> {
  const j = await getJson(p, join(p.baseUrl, "/user/balance"));
  const parsed = parseBalancePayload(j);
  if (!parsed) throw new ProviderError("DeepSeek balance response unrecognized", 502);
  return { ...parsed, fetchedAt: Date.now() };
}

async function togetherUsage(p: ResolvedProvider): Promise<ProviderBalance> {
  // Together exposes usage (beta, org key), not balance.
  const origin = new URL(p.baseUrl).origin;
  const month = new Date().toISOString().slice(0, 7);
  let cursor: string | undefined;
  let total = 0;
  let pages = 0;
  do {
    const qs = new URLSearchParams({ month, granularity: "day", limit: "1000" });
    if (cursor) qs.set("cursor", cursor);
    const j = await getJson(p, `${origin}/v1/billing/usage?${qs.toString()}`);
    const items = Array.isArray(j?.line_items) ? j.line_items : [];
    for (const it of items) {
      const c = num(it?.cost);
      if (c !== undefined) total += c;
    }
    cursor =
      typeof j?.next_cursor === "string" && j.next_cursor ? j.next_cursor : undefined;
    pages += 1;
  } while (cursor && pages < 5);
  return {
    used: total,
    detail: "spend this month · Together doesn't expose balance via API",
    fetchedAt: Date.now(),
  };
}

const PROBE_PATHS = [
  "/credits",
  "/balance",
  "/user/balance",
  "/dashboard/billing/credit_grants",
  "/auth/key",
  "/me",
  "/usage",
];

async function genericBalance(p: ResolvedProvider): Promise<ProviderBalance> {
  let lastErr: unknown;
  for (const path of PROBE_PATHS) {
    try {
      const j = await getJson(p, join(p.baseUrl, path));
      const parsed = parseBalancePayload(j);
      if (
        parsed &&
        (parsed.remaining !== undefined ||
          parsed.granted !== undefined ||
          parsed.used !== undefined)
      ) {
        return { ...parsed, fetchedAt: Date.now() };
      }
    } catch (e) {
      lastErr = e;
    }
  }
  if (p.id === "arena") {
    throw new ProviderError(
      "Arena doesn't expose balance via its API — check Usage at platform.arena.ai/dashboard (promotional credit included there).",
      404,
    );
  }
  throw lastErr instanceof Error
    ? lastErr
    : new ProviderError("No balance endpoint responded", 404);
}

export async function fetchProviderBalance(
  p: ResolvedProvider,
): Promise<ProviderBalance> {
  switch (p.id) {
    case "openrouter":
      return openRouterBalance(p);
    case "deepinfra":
      return deepInfraBalance(p);
    case "deepseek":
      return deepSeekBalance(p);
    case "together":
      return togetherUsage(p);
    default:
      return genericBalance(p);
  }
}

export function formatBalance(b: ProviderBalance): string {
  const sym =
    !b.currency || b.currency === "USD"
      ? "$"
      : b.currency === "CNY"
        ? "¥"
        : `${b.currency} `;
  const fmt = (n: number) =>
    sym +
    n.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const parts: string[] = [];
  if (b.remaining !== undefined) parts.push(`${fmt(b.remaining)} remaining`);
  if (b.granted !== undefined) parts.push(`granted ${fmt(b.granted)}`);
  if (b.used !== undefined) parts.push(`used ${fmt(b.used)}`);
  if (b.detail) parts.push(b.detail);
  return parts.join(" · ") || "Balance unavailable";
}
