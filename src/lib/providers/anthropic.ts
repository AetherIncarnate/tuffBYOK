import type { ProviderAdapter } from "./ProviderAdapter";
import { ensureOk, fetchVia, readSse } from "./http";
import { ProviderError } from "../errors";
import { inferCapabilities, supportsWebSearch } from "../models/detect";
import { AnthropicToolTracker } from "../toolcalls";

/**
 * Anthropic native Messages API adapter.
 * - Sends `anthropic-dangerous-direct-browser-access: true` so the API
 *   accepts calls straight from the browser (see Anthropic CORS docs).
 * - Parses `thinking_delta` / `text_delta` content-block deltas so Claude's
 *   extended thinking renders in the Thought process card.
 */
function headers(apiKey: string, extra?: Record<string, string>) {
  return {
    "content-type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
    ...extra,
  };
}

export const anthropicAdapter: ProviderAdapter = {
  async fetchModels(provider) {
    const res = await fetchVia(
      `${provider.baseUrl.replace(/\/$/, "")}/models`,
      { method: "GET", headers: headers(provider.apiKey, provider.extraHeaders) },
      provider.useProxy,
    );
    await ensureOk(res);
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    return list.map((m) =>
      inferCapabilities({
        id: String(m.id),
        name: m.display_name ? String(m.display_name) : undefined,
        contextLength: typeof m.context_length === "number" ? m.context_length : 200_000,
      }),
    );
  },

  async *streamChat(req) {
    const { provider, modelId } = req;
    const messages = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => {
        if (m.images && m.images.length && m.role === "user") {
          const blocks: any[] = [{ type: "text", text: m.content }];
          for (const url of m.images) {
            const match = /^data:([^;]+);base64,(.*)$/.exec(url);
            if (match) {
              blocks.push({
                type: "image",
                source: { type: "base64", media_type: match[1], data: match[2] },
              });
            }
          }
          return { role: m.role, content: blocks };
        }
        return { role: m.role, content: m.content };
      });

    const body: Record<string, unknown> = {
      model: modelId,
      messages,
      max_tokens: 8192,
      stream: true,
      temperature: req.temperature ?? 0.7,
    };
    if (req.system) body.system = req.system;
    if (req.thinkingEnabled) {
      body.thinking = { type: "enabled", budget_tokens: 2048 };
      // Anthropic requires temperature 0/1 with extended thinking
      if (typeof body.temperature === "number" && body.temperature > 1) body.temperature = 1;
    }
    if (req.webSearch && supportsWebSearch("anthropic", modelId)) {
      body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }];
    }

    const res = await fetchVia(
      `${provider.baseUrl.replace(/\/$/, "")}/messages`,
      {
        method: "POST",
        headers: headers(provider.apiKey, provider.extraHeaders),
        body: JSON.stringify(body),
        signal: req.signal,
      },
      provider.useProxy,
    );
    await ensureOk(res);

    const toolTracker = new AnthropicToolTracker();
    let inputTokens = 0;
    let outputTokens = 0;
    for await (const evt of readSse(res)) {
      if (evt?.type === "error" || evt?.error) {
        throw new ProviderError(
          evt?.error?.message ?? "Anthropic stream error",
          evt?.error?.type === "overloaded_error" ? 529 : undefined,
          evt,
        );
      }
      if (evt?.type === "message_start") {
        const u = evt.message?.usage;
        if (typeof u?.input_tokens === "number") inputTokens = u.input_tokens;
        continue;
      }
      if (evt?.type === "message_delta") {
        if (typeof evt.usage?.output_tokens === "number") {
          outputTokens = evt.usage.output_tokens;
        }
        yield { usage: { prompt: inputTokens, completion: outputTokens } };
      }
      if (evt?.type === "message_stop") {
        yield { usage: { prompt: inputTokens, completion: outputTokens } };
      }
      if (evt?.type === "content_block_start") {
        const rec = toolTracker.onBlockStart(evt.index ?? 0, evt.content_block);
        if (rec) yield { toolCalls: [rec] };
        continue;
      }
      if (evt?.type === "content_block_delta") {
        toolTracker.onDelta(evt.index ?? 0, evt.delta);
      }
      if (evt?.type === "content_block_stop") {
        const rec = toolTracker.onBlockStop(evt.index ?? 0);
        if (rec) yield { toolCalls: [rec] };
        continue;
      }
      const delta = evt?.delta;
      if (!delta) continue;
      if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
        yield { reasoning: delta.thinking };
      } else if (delta.type === "text_delta" && typeof delta.text === "string") {
        yield { content: delta.text };
      }
    }
  },
};
