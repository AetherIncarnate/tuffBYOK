import type { MessageError, ErrorKind } from "./types";

/** Thrown by provider adapters; classified into a user-friendly MessageError. */
export class ProviderError extends Error {
  status?: number;
  payload?: unknown;
  retryAfterSeconds?: number;
  constructor(message: string, status?: number, payload?: unknown, retryAfterSeconds?: number) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.payload = payload;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function extractMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const p = payload as Record<string, any>;
  if (typeof p.message === "string") return p.message;
  if (typeof p.detail === "string") return p.detail;
  if (p.error && typeof p.error === "object") {
    const e = p.error as Record<string, any>;
    if (typeof e.message === "string") return e.message;
    if (typeof e.type === "string") return e.type;
  }
  if (typeof p.error === "string") return p.error;
  return undefined;
}

function extractCode(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const p = payload as Record<string, any>;
  const e = p.error && typeof p.error === "object" ? (p.error as Record<string, any>) : undefined;
  const code = e?.code ?? p.code ?? e?.type ?? p.type ?? e?.status;
  return code === undefined || code === null ? undefined : String(code);
}

const RE = {
  balance:
    /insufficient[ _-]?(quota|credits?|balance|funds?)|out of credits?|no credits?|balance|billing|payment required|insufficient_quota|exceeded your current quota|credits? (?:are )?(?:exhausted|depleted)|top ?up|add funds/i,
  modelGone:
    /deprecat|decommission|sunset|no longer available|retired|model_not_found|model not found|does not exist|not supported.*model|model.*not.*(found|available|exist)|unknown model|invalid model/i,
  context:
    /context.*(length|window|limit|max)|maximum context|token limit|too many tokens|prompt is too long|context_length_exceeded|max_tokens.*exceed|exceeds? the (maximum )?(context|token)/i,
  contentFilter:
    /content.?filter|content.?policy|flagged|blocked.*content|safety.*(block|filter)|provider.*blocked|violat.*polic/i,
  overloaded: /overloaded|server (?:is )?busy|too many requests.*server|temporarily unavailable/i,
  timeout: /timed? ?out|deadline|request timeout/i,
  permission: /permission|not authorized|access denied|forbidden|no access|does not have access|not.*entitled/i,
};

export function classifyError(
  err: unknown,
  ctx: { providerId?: string; providerName?: string; modelId?: string },
): MessageError {
  const name = ctx.providerName ?? "The provider";
  const model = ctx.modelId ?? "this model";

  if (err instanceof DOMException && err.name === "AbortError") {
    return {
      kind: "aborted",
      title: "Generation stopped",
      message: "You stopped this response. Partial output (if any) was discarded.",
      providerId: ctx.providerId,
      modelId: ctx.modelId,
    };
  }

  // Browser fetch TypeErrors are how CORS blocks / offline surface.
  const isNetwork =
    err instanceof TypeError ||
    (err instanceof Error && /failed to fetch|networkerror|load failed/i.test(err.message));

  if (isNetwork) {
    return {
      kind: "network",
      title: "Network or CORS failure",
      message: `${name} could not be reached from the browser. This is usually a CORS block (the provider refuses direct browser calls), the endpoint is down, or you are offline. Try enabling “Use Vercel Proxy for CORS” in Settings → Providers, then retry.`,
      providerId: ctx.providerId,
      modelId: ctx.modelId,
      looksLikeCors: true,
      raw: err instanceof Error ? { name: err.name, message: err.message } : String(err),
    };
  }

  if (err instanceof ProviderError) {
    const status = err.status;
    const upstream = extractMessage(err.payload) ?? err.message;
    const code = extractCode(err.payload);
    const hay = `${code ?? ""} ${upstream}`;
    const base = {
      status,
      code,
      providerId: ctx.providerId,
      modelId: ctx.modelId,
      retryAfterSeconds: err.retryAfterSeconds,
      raw: err.payload ?? { message: err.message },
    } as const;

    // ── Pattern-first classification (providers reuse statuses creatively) ──
    if (RE.balance.test(hay) || status === 402) {
      return {
        ...base,
        kind: "insufficient_balance" satisfies ErrorKind,
        title: "Insufficient balance or credits",
        message: `${name} says this account is out of usable credit for ${model}.\n\nUpstream: ${upstream}\n\nTop up your balance (or check plan limits) at the provider, then retry. If you're on a free tier, pick a model marked Free in the model picker.`,
      };
    }
    if (RE.modelGone.test(hay) && (status === 400 || status === 404 || status === undefined || /model/i.test(hay))) {
      return {
        ...base,
        kind: "model_gone" satisfies ErrorKind,
        title: "Model decommissioned or unavailable",
        message: `“${model}” is not available at ${name} — it may have been retired/decommissioned, renamed, or isn't offered on your plan.\n\nUpstream: ${upstream}\n\nHit Sync in the model picker for the live catalog, or choose a similar model and retry.`,
      };
    }
    if (RE.context.test(hay)) {
      return {
        ...base,
        kind: "context_length" satisfies ErrorKind,
        title: "Context length exceeded",
        message: `This conversation is too long for ${model}'s context window.\n\nUpstream: ${upstream}\n\nStart a new chat, trim the history, or switch to a model with a larger context window.`,
      };
    }
    if (RE.contentFilter.test(hay)) {
      return {
        ...base,
        kind: "content_filter" satisfies ErrorKind,
        title: "Blocked by content policy",
        message: `The provider's safety/content filter blocked this request.\n\nUpstream: ${upstream}\n\nRephrase the prompt, or try a different model/provider. This is a provider-side policy decision — the app can't override it.`,
      };
    }
    if (status === 408 || RE.timeout.test(hay)) {
      return {
        ...base,
        kind: "timeout" satisfies ErrorKind,
        title: "Request timed out",
        message: `${name} took too long to respond (HTTP ${status ?? "?"}).\n\nUpstream: ${upstream}\n\nRetry — long prompts and reasoning models are the usual cause. A shorter prompt or a faster model helps.`,
      };
    }
    if (/paid_model_auth_required|sign in to use this model/i.test(`${code ?? ""} ${hay}`)) {
      const kiloPaid = ctx.providerId === "kilo";
      return {
        ...base,
        kind: "auth",
        title: "Sign-in required for paid model",
        message: kiloPaid
          ? `“${model}” is a paid model on Kilo Gateway — free (:free) models work anonymously, but paid ones require a signed-in Kilo account (upstream: ${upstream}).\n\nAdd your Kilo API key in Settings → Providers & Routers → Kilo Gateway (from kilocode.ai), or switch to a :free model.`
          : `${name} requires sign-in for this model (upstream: ${upstream}). Add the provider's API key in Settings → Providers & Routers, or pick a free-tier model.`,
      };
    }
    if (status === 401 || status === 403 || (code !== undefined && /unauthorized|authentication|invalid.*key|api_key/i.test(code))) {
      const permissionish = status === 403 || RE.permission.test(hay);
      return {
        ...base,
        kind: "auth",
        title: permissionish ? "Access denied for this model/key" : "Invalid or missing API key",
        message: permissionish
          ? `${name} rejected the request (HTTP ${status}). The key is probably valid but lacks access to ${model} — check plan entitlements/model permissions, or pick a model your plan includes.\n\nUpstream: ${upstream}`
          : `${name} rejected the request (HTTP ${status}). Check that the API key for this provider/router is correct and complete (no stray spaces), then retry.\n\nUpstream: ${upstream}`,
      };
    }
    if (status === 429) {
      return {
        ...base,
        kind: "rate_limit",
        title: "Rate limit hit",
        message: `${upstream}${err.retryAfterSeconds ? `\n\nRetry after ~${err.retryAfterSeconds}s.` : ""}\n\nYou're sending requests faster than ${name} allows (per-minute/second quota), or you've hit a usage cap. Wait, slow down, or switch to a higher-limit/free model.`,
      };
    }
    if (status === 529 || (status === 503 && RE.overloaded.test(hay))) {
      return {
        ...base,
        kind: "overloaded" satisfies ErrorKind,
        title: "Provider overloaded",
        message: `${name} is temporarily overloaded (HTTP ${status}).\n\nUpstream: ${upstream}\n\nWait a few seconds and retry, or route the same model through another provider/router.`,
      };
    }
    if (status === 404) {
      return {
        ...base,
        kind: "not_found",
        title: "Model or endpoint not found",
        message: `Nothing at that address (HTTP 404) for ${model} at ${name}. Check the model ID spelling, or that the endpoint URL is right (custom routers must be OpenAI-compatible, ending in /v1).\n\nUpstream: ${upstream}`,
      };
    }
    if (status === 400) {
      return {
        ...base,
        kind: "bad_request",
        title: "Invalid request",
        message: `The request was rejected (HTTP 400). Common causes: sending images to a text-only model, an unsupported parameter, or a malformed message.\n\nUpstream: ${upstream}`,
      };
    }
    if (status !== undefined && status >= 500) {
      return {
        ...base,
        kind: "server",
        title: "Provider server error",
        message: `${name} returned HTTP ${status}. This is usually temporary — retry in a moment.\n\nUpstream: ${upstream}`,
      };
    }
    return {
      ...base,
      kind: "unknown",
      title: "Provider error",
      message: upstream,
    };
  }

  const msg = err instanceof Error ? err.message : String(err);
  return {
    kind: "unknown",
    title: "Something failed",
    message: msg,
    providerId: ctx.providerId,
    modelId: ctx.modelId,
    raw: { message: msg },
  };
}
