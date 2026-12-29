import type { ModelInfo } from "../types";
import type { ChatCompletionRequest, ProviderAdapter, StreamChunk } from "./ProviderAdapter";
import { ensureOk, fetchVia, readSse, ThinkSplitter } from "./http";
import { ProviderError } from "../errors";
import { inferCapabilities } from "../models/detect";

/**
 * Generic OpenAI-compatible adapter. Powers OpenAI, OpenRouter, Groq,
 * DeepSeek, xAI, Mistral, Ollama, LiteLLM and any custom router that
 * speaks `POST /chat/completions` + `GET /models`.
 */
export const openAICompatAdapter: ProviderAdapter = {
  async fetchModels(provider) {
    const res = await fetchVia(
      `${provider.baseUrl.replace(/\/$/, "")}/models`,
      {
        method: "GET",
        headers: {
          ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}),
          ...provider.extraHeaders,
        },
      },
      provider.useProxy,
    );
    await ensureOk(res);
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.models)
        ? json.models // Ollama shape
        : [];
    return list
      .map((m): ModelInfo => {
        const pricing =
          m.pricing?.prompt !== undefined && m.pricing?.completion !== undefined
            ? `$${Number(m.pricing.prompt).toFixed(4)}/$${Number(m.pricing.completion).toFixed(4)} per 1M`
            : undefined;
        return inferCapabilities({
          id: String(m.id ?? m.name ?? ""),
          name: m.name ? String(m.name) : undefined,
          contextLength: m.context_length ?? m.contextLength ?? undefined,
          pricing,
          free:
            m.pricing?.prompt !== undefined && m.pricing?.completion !== undefined
              ? Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0
              : undefined,
        });
      })
      .filter((m) => m.id.length > 0)
      .sort((a, b) => a.id.localeCompare(b.id));
  },

  async *streamChat(req) {
    const { provider, modelId } = req;
    const splitter = new ThinkSplitter();

    const messages: any[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    for (const m of req.messages) {
      if (m.images && m.images.length && m.role === "user") {
        messages.push({
          role: m.role,
          content: [
            { type: "text", text: m.content },
            ...m.images.map((url) => ({ type: "image_url", image_url: { url } })),
          ],
        });
      } else {
        messages.push({ role: m.role, content: m.content });
      }
    }

    const body: Record<string, unknown> = {
      model: modelId,
      messages,
      stream: true,
      temperature: req.temperature ?? 0.7,
    };
    if (provider.id === "openrouter") {
      // Ask OpenRouter to surface reasoning tokens in `delta.reasoning`.
      body.reasoning = { enabled: !!req.thinkingEnabled };
      body.stream_options = { include_usage: true };
    }

    const res = await fetchVia(
      `${provider.baseUrl.replace(/\/$/, "")}/chat/completions`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}),
          ...provider.extraHeaders,
        },
        body: JSON.stringify(body),
        signal: req.signal,
      },
      provider.useProxy,
    );
    await ensureOk(res);

    for await (const evt of readSse(res)) {
      if (evt?.error) {
        throw new ProviderError(
          typeof evt.error === "string" ? evt.error : "Provider stream error",
          evt.error?.code ? Number(evt.error.code) || undefined : undefined,
          evt,
        );
      }
      const choice = evt?.choices?.[0];
      const delta = choice?.delta ?? {};
      const rawContent: string = typeof delta.content === "string" ? delta.content : "";
      // Dedicated reasoning fields (DeepSeek `reasoning_content`, OpenRouter `reasoning`)
      const fieldReasoning: string =
        (typeof delta.reasoning_content === "string" && delta.reasoning_content) ||
        (typeof delta.reasoning === "string" && delta.reasoning) ||
        "";
      const split = splitter.push(rawContent);
      const chunk: StreamChunk = {
        content: split.content || undefined,
        reasoning: (split.reasoning || fieldReasoning) || undefined,
        usage: evt?.usage
          ? { prompt: evt.usage.prompt_tokens, completion: evt.usage.completion_tokens }
          : undefined,
      };
      if (chunk.content || chunk.reasoning || chunk.usage) yield chunk;
    }
    const tail = splitter.flush();
    if (tail.content || tail.reasoning) {
      yield { content: tail.content || undefined, reasoning: tail.reasoning || undefined };
    }
  },
};
