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
  const code = e?.code ?? p.code ?? e?.type ?? p.type;
  return code === undefined || code === null ? undefined : String(code);
}

export function classifyError(
  err: unknown,
  ctx: { providerId?: string; providerName?: string; modelId?: string },
): MessageError {
  const name = ctx.providerName ?? "The provider";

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
    let kind: ErrorKind = "unknown";
    let title = "Provider error";
    let message = upstream;

    if (status === 401 || status === 403) {
      kind = "auth";
      title = "Invalid or missing API key";
      message = `${name} rejected the request (HTTP ${status}). Check that the API key for this provider/router is correct and has access to the selected model.\n\nUpstream: ${upstream}`;
    } else if (status === 429) {
      kind = "rate_limit";
      title = "Rate limit or insufficient credits";
      message = `${upstream}${err.retryAfterSeconds ? `\n\nRetry after ~${err.retryAfterSeconds}s.` : ""}\n\nYou may be out of credits, over quota, or sending requests too quickly.`;
    } else if (status === 404) {
      kind = "not_found";
      title = "Invalid model ID";
      message = `The model “${ctx.modelId ?? "?"}” was not found at ${name} (HTTP 404). It may be mistyped, deprecated, or unavailable on your key’s plan.\n\nUpstream: ${upstream}`;
    } else if (status === 400) {
      kind = "bad_request";
      title = "Invalid request";
      message = `The request was rejected (HTTP 400). Common causes: sending images to a text-only model, an unsupported parameter, too-long context, or a malformed message.\n\nUpstream: ${upstream}`;
    } else if (status !== undefined && status >= 500) {
      kind = "server";
      title = "Provider server error";
      message = `${name} returned HTTP ${status}. This is usually temporary — retry in a moment.\n\nUpstream: ${upstream}`;
    }

    return {
      kind,
      title,
      message,
      status,
      code,
      providerId: ctx.providerId,
      modelId: ctx.modelId,
      retryAfterSeconds: err.retryAfterSeconds,
      raw: err.payload ?? { message: err.message },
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
