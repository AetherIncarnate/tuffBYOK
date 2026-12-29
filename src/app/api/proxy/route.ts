import { NextRequest } from "next/server";

/**
 * Stateless CORS proxy.
 *
 * The browser POSTs { url, method, headers, body } here and we forward the
 * request verbatim, streaming the upstream SSE response back. Nothing is
 * logged or stored — the API key exists only for the life of this request.
 * Enable per-provider in Settings → Providers ("Use Vercel Proxy for CORS").
 */

export const runtime = "edge";

const MAX_BODY_BYTES = 8 * 1024 * 1024;

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(req: NextRequest) {
  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return jsonError("proxy: invalid JSON body", 400);
  }

  const target: unknown = payload?.url;
  if (typeof target !== "string" || !target) {
    return jsonError("proxy: missing target url", 400);
  }

  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return jsonError("proxy: invalid target url", 400);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return jsonError("proxy: only http/https targets are allowed", 400);
  }

  const method = typeof payload.method === "string" ? payload.method.toUpperCase() : "GET";
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    return jsonError("proxy: method not allowed", 400);
  }

  const body: unknown = payload.body;
  if (typeof body === "string" && body.length > MAX_BODY_BYTES) {
    return jsonError("proxy: request body too large", 413);
  }

  const headers = new Headers();
  const rawHeaders = (payload.headers ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (typeof v === "string") headers.set(k, v);
  }
  headers.delete("host");
  headers.delete("content-length");

  let upstream: Response;
  try {
    upstream = await fetch(url.toString(), {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : typeof body === "string" ? body : undefined,
      redirect: "follow",
    });
  } catch (err) {
    return jsonError(
      `proxy: upstream unreachable (${err instanceof Error ? err.message : "network error"})`,
      502,
    );
  }

  const outHeaders = new Headers();
  const ct = upstream.headers.get("content-type");
  if (ct) outHeaders.set("content-type", ct);
  const retryAfter = upstream.headers.get("retry-after");
  if (retryAfter) outHeaders.set("retry-after", retryAfter);
  outHeaders.set("cache-control", "no-store");

  // Stream SSE straight through (no buffering).
  return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
}
