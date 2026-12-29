import { ProviderError } from "../errors";

/**
 * Proxy-aware fetch.
 * When `useProxy` is on, the request is tunnelled through the stateless
 * Next.js edge route `/api/proxy` (forwards only — never logs or stores keys),
 * which sidesteps browser CORS blocks from providers/routers.
 */
export async function fetchVia(
  url: string,
  init: RequestInit,
  useProxy: boolean,
): Promise<Response> {
  if (!useProxy) return fetch(url, init);

  const headers: Record<string, string> = {};
  if (init.headers) {
    const h = init.headers as Record<string, string>;
    for (const [k, v] of Object.entries(h)) headers[k] = v;
  }
  const res = await fetch("/api/proxy", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url,
      method: init.method ?? "GET",
      headers,
      body: typeof init.body === "string" ? init.body : undefined,
    }),
    signal: init.signal,
  });
  // Proxy-level failures (validation etc.) come back non-2xx with token JSON.
  if (res.status === 502 || res.status === 400) {
    const payload = await res.json().catch(() => undefined);
    const msg = (payload as any)?.error;
    if (typeof msg === "string" && /proxy/i.test(msg)) {
      throw new ProviderError(msg, res.status, payload);
    }
    // otherwise it's the upstream error body — hand it back for classification
    return new Response(JSON.stringify(payload ?? {}), {
      status: res.status,
      headers: { "content-type": "application/json" },
    });
  }
  return res;
}

export async function ensureOk(res: Response): Promise<void> {
  if (res.ok) return;
  const text = await res.text().catch(() => "");
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { message: text || res.statusText };
  }
  const retryHeader = res.headers.get("retry-after");
  const retryAfterSeconds = retryHeader ? Number.parseInt(retryHeader, 10) || undefined : undefined;
  throw new ProviderError(
    `HTTP ${res.status} ${res.statusText}`,
    res.status,
    payload,
    retryAfterSeconds,
  );
}

/** Reads an SSE stream, yielding parsed `data:` payloads (skips [DONE]). */
export async function* readSse(res: Response): AsyncGenerator<any> {
  // Some endpoints ignore `stream: true` and return a single JSON payload.
  // Surface it as one event so adapters can apply their non-stream shapes
  // (choice.message…) instead of rendering an empty response.
  const contentType = res.headers?.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const json = JSON.parse(await res.text());
      if (json && typeof json === "object") yield json;
    } catch {
      /* unparseable body — nothing to yield */
    }
    return;
  }
  if (!res.body) throw new ProviderError("Empty response body from provider", res.status);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]" || data === "") continue;
        try {
          yield JSON.parse(data);
        } catch {
          /* partial / keep-alive line — skip */
        }
      }
    }
    const tail = buffer.trim();
    if (tail.startsWith("data:") && tail !== "data: [DONE]") {
      try {
        yield JSON.parse(tail.slice(5).trim());
      } catch {
        /* ignore */
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Splits inline `<think>…</think>` reasoning out of a content stream
 * (DeepSeek-R1, many OpenRouter/LiteLLM-routed reasoning models).
 * Feed raw deltas; collect {content, reasoning} out.
 */
export class ThinkSplitter {
  private inThink = false;
  private pending = "";

  push(delta: string): { content: string; reasoning: string } {
    let content = "";
    let reasoning = "";
    this.pending += delta;

    for (;;) {
      if (!this.inThink) {
        const idx = this.pending.indexOf("<think>");
        if (idx === -1) {
          // hold back a possible partial "<think" at the buffer tail
          const hold = Math.max(0, this.pending.length - 7);
          content += this.pending.slice(0, hold);
          this.pending = this.pending.slice(hold);
          break;
        }
        content += this.pending.slice(0, idx);
        this.pending = this.pending.slice(idx + "<think>".length);
        this.inThink = true;
      } else {
        const idx = this.pending.indexOf("</think>");
        if (idx === -1) {
          const hold = Math.max(0, this.pending.length - 8);
          reasoning += this.pending.slice(0, hold);
          this.pending = this.pending.slice(hold);
          break;
        }
        reasoning += this.pending.slice(0, idx);
        this.pending = this.pending.slice(idx + "</think>".length);
        this.inThink = false;
      }
    }
    // leading newline after </think> is noise
    if (reasoning === "" && content.startsWith("\n")) content = content.slice(1);
    return { content, reasoning };
  }

  flush(): { content: string; reasoning: string } {
    const rest = this.pending;
    this.pending = "";
    return this.inThink ? { content: "", reasoning: rest } : { content: rest, reasoning: "" };
  }
}
