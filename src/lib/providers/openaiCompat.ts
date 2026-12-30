import type { MediaPart, ModelInfo } from "../types";
import type { ChatCompletionRequest, ProviderAdapter, StreamChunk } from "./ProviderAdapter";
import { ensureOk, fetchVia, readSse, ThinkSplitter } from "./http";
import {
  applyToolCallDeltas,
  toolCallAccumRecords,
  toolCallsFromMessage,
  type ToolCallAccum,
} from "../toolcalls";
import { ProviderError } from "../errors";
import { inferCapabilities, isAudioOutputModel, isImageModel } from "../models/detect";


/** Best-effort media extraction from chat payloads (routers vary widely). */
function mediaFromUrl(url: string, mimeHint?: string): MediaPart {
  const mime = mimeHint ?? (/^data:([^;,]+)/.exec(url)?.[1] ?? "");
  let kind: MediaPart["kind"] = "image";
  if (mime.startsWith("video/") || /\.(mp4|webm|mov)(\?|$)/i.test(url)) kind = "video";
  else if (mime.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|flac)(\?|$)/i.test(url)) kind = "audio";
  return url.startsWith("data:")
    ? { kind, dataUrl: url, mime: mime || undefined }
    : { kind, url, mime: mime || undefined };
}

function extractMedia(obj: any): MediaPart[] {
  if (!obj || typeof obj !== "object") return [];
  const out: MediaPart[] = [];
  const pushUrl = (url: unknown, mime?: string) => {
    if (typeof url === "string" && url.length > 0) out.push(mediaFromUrl(url, mime));
  };
  if (Array.isArray(obj.images)) {
    for (const item of obj.images) {
      if (typeof item === "string") pushUrl(item);
      else if (item?.b64_json) {
        out.push({ kind: "image", dataUrl: `data:image/png;base64,${item.b64_json}`, mime: "image/png" });
      } else pushUrl(item?.image_url?.url ?? item?.url, item?.mime_type ?? item?.mimeType);
    }
  }
  pushUrl(obj.image_url?.url);
  pushUrl(obj.video_url?.url ?? obj.video?.url);
  pushUrl(typeof obj.audio_url === "string" ? obj.audio_url : obj.audio_url?.url ?? obj.audio?.url);
  if (Array.isArray(obj.content)) {
    for (const part of obj.content) {
      if (part?.type === "image_url") pushUrl(part.image_url?.url);
      else if (part?.type === "video_url") pushUrl(part.video_url?.url ?? part.video?.url);
      else if (part?.type === "image" && part.image?.url) pushUrl(part.image.url);
      else if (part?.type === "audio" && part.data)
        out.push({ kind: "audio", dataUrl: `data:audio/wav;base64,${part.data}`, mime: "audio/wav" });
    }
  }
  return out;
}

function buildWireMessages(req: ChatCompletionRequest): any[] {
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
  return messages;
}

/** Providers whose OpenAI-compatible API exposes a standard
 *  POST /images/generations endpoint (same request/response shape). */
const IMAGE_ENDPOINT_PROVIDERS = new Set([
  "openai",
  "together",
  "fireworks",
  "deepinfra",
  "nebius",
  "aimlapi",
]);

/** Image-generation branch: /images/generations where supported, routers via chat media. */
async function* streamImageGeneration(
  req: ChatCompletionRequest,
): AsyncGenerator<StreamChunk> {
  const { provider, modelId } = req;
  const prompt =
    [...req.messages].reverse().find((m) => m.role === "user")?.content?.trim() ||
    "Generate an image";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}),
    ...provider.extraHeaders,
  };
  const base = provider.baseUrl.replace(/\/$/, "");

  if (IMAGE_ENDPOINT_PROVIDERS.has(provider.id)) {
    const res = await fetchVia(`${base}/images/generations`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: modelId,
        prompt,
        n: 1,
        size: "1024x1024",
        ...(modelId.startsWith("dall-e-3") ? { response_format: "b64_json" } : {}),
      }),
      signal: req.signal,
    }, provider.useProxy);
    await ensureOk(res);
    const json = await res.json();
    const item = json?.data?.[0];
    if (item?.b64_json) {
      yield { media: [{ kind: "image", dataUrl: `data:image/png;base64,${item.b64_json}`, mime: "image/png" }] };
    } else if (item?.url) {
      yield { media: [{ kind: "image", url: item.url }] };
    } else {
      throw new ProviderError("Image response contained no image data", res.status, json);
    }
    return;
  }

  // Routers / custom endpoints: ask for image modality over chat completions.
  const res = await fetchVia(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: modelId,
      messages: buildWireMessages(req),
      modalities: ["image", "text"],
      stream: false,
    }),
    signal: req.signal,
  }, provider.useProxy);
  await ensureOk(res);
  const json = await res.json();
  const message = json?.choices?.[0]?.message;
  const media = extractMedia(message);
  if (media.length) yield { media };
  const text = typeof message?.content === "string"
    ? message.content
    : Array.isArray(message?.content)
      ? message.content.filter((part: any) => part?.type === "text").map((part: any) => part.text).join("")
      : "";
  if (text) yield { content: text };
  const u = (json as any)?.usage;
  if (u) {
    yield {
      usage: {
        prompt: u.prompt_tokens ?? u.input_tokens,
        completion: u.completion_tokens ?? u.output_tokens,
      },
    };
  }
  if (!media.length && !text) {
    throw new ProviderError("Image model returned no image data", res.status, json);
  }
}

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
        // Catalog pricing is per-token (OpenRouter shape) — convert to
        // numeric per-1M rates for cost math + a readable display string.
        const priceInputPer1M =
          m.pricing?.prompt !== undefined ? Number(m.pricing.prompt) * 1_000_000 : undefined;
        const priceOutputPer1M =
          m.pricing?.completion !== undefined
            ? Number(m.pricing.completion) * 1_000_000
            : undefined;
        const pricing =
          priceInputPer1M !== undefined && priceOutputPer1M !== undefined
            ? `$${priceInputPer1M.toFixed(2)}/$${priceOutputPer1M.toFixed(2)} per 1M`
            : undefined;
        return inferCapabilities({
          id: String(m.id ?? m.name ?? ""),
          name: m.name ? String(m.name) : undefined,
          contextLength: m.context_length ?? m.contextLength ?? m.context_window ?? undefined,
          pricing,
          priceInputPer1M,
          priceOutputPer1M,
          free:
            priceInputPer1M !== undefined && priceOutputPer1M !== undefined
              ? priceInputPer1M === 0 && priceOutputPer1M === 0
              : undefined,
        });
      })
      .filter((m) => m.id.length > 0)
      .sort((a, b) => a.id.localeCompare(b.id));
  },

  async *streamChat(req) {
    const { provider, modelId } = req;
    if (isImageModel(modelId)) {
      yield* streamImageGeneration(req);
      return;
    }
    const splitter = new ThinkSplitter();
    const messages = buildWireMessages(req);

    const body: Record<string, unknown> = {
      model: modelId,
      messages,
      stream: true,
      temperature: req.temperature ?? 0.7,
    };
    const audioModel = isAudioOutputModel(modelId);
    if (req.audioVoice || audioModel) {
      // Dedicated audio-output models (Lyria, TTS, audio-preview) require
      // the audio modality but take no voice/format params; the audio
      // object is only for opting ordinary text models into spoken replies.
      body.modalities = ["text", "audio"];
      if (req.audioVoice && !audioModel) {
        body.audio = { voice: req.audioVoice, format: "wav" };
      }
    }
    if (provider.id === "openrouter") {
      // Ask OpenRouter to surface reasoning tokens in `delta.reasoning`.
      body.reasoning = { enabled: !!req.thinkingEnabled };
    }
    if (req.webSearch) {
      if (provider.id === "openrouter") {
        body.plugins = [{ id: "web-search" }];
      } else if (
        provider.id === "openai" &&
        modelId.toLowerCase().includes("search-preview")
      ) {
        body.web_search_options = {};
      } else if (provider.id === "xai" && /grok-[34]/.test(modelId.toLowerCase())) {
        body.tools = [{ type: "web_search" }];
      }
    }
    // Ask for token usage in the final stream chunk (OpenAI requires the
    // opt-in; most compat endpoints accept it). Skipped for loopback
    // servers, and retried without it on a 400 for strict APIs.
    const isLoopback = /localhost|127\.0\.0\.1|\[::1\]/.test(provider.baseUrl);
    const includeUsage = !isLoopback;

    const doFetch = async (withUsage: boolean): Promise<Response> => {
      const payload = withUsage
        ? { ...body, stream_options: { include_usage: true } }
        : body;
      const res = await fetchVia(
        `${provider.baseUrl.replace(/\/$/, "")}/chat/completions`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}),
            ...provider.extraHeaders,
          },
          body: JSON.stringify(payload),
          signal: req.signal,
        },
        provider.useProxy,
      );
      await ensureOk(res);
      return res;
    };

    let res: Response;
    try {
      res = await doFetch(includeUsage);
    } catch (e) {
      if (includeUsage && e instanceof ProviderError && e.status === 400) {
        res = await doFetch(false);
      } else {
        throw e;
      }
    }

    const toolAccum = new Map<number, ToolCallAccum>();
    let sawStreamContent = false;
    let usedMessageFallback = false;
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
      applyToolCallDeltas(toolAccum, delta.tool_calls);
      if (delta.function_call) {
        applyToolCallDeltas(toolAccum, [{ index: 0, function: delta.function_call }]);
      }
      const rawContent: string = typeof delta.content === "string" ? delta.content : "";
      if (rawContent) sawStreamContent = true;
      // Non-streaming JSON shape (provider ignored `stream: true`): content
      // arrives as choice.message instead of deltas — consume it exactly once.
      let fallbackContent = "";
      if (!sawStreamContent && !usedMessageFallback && choice?.message) {
        const mc = choice.message.content;
        if (typeof mc === "string") {
          fallbackContent = mc;
        } else if (Array.isArray(mc)) {
          fallbackContent = mc
            .filter((part: any) => part?.type === "text" && typeof part.text === "string")
            .map((part: any) => part.text)
            .join("");
        }
        if (fallbackContent) usedMessageFallback = true;
      }
      const effectiveRaw = fallbackContent || rawContent;
      // Dedicated reasoning fields (DeepSeek `reasoning_content`, OpenRouter `reasoning`)
      const fieldReasoning: string =
        (typeof delta.reasoning_content === "string" && delta.reasoning_content) ||
        (typeof delta.reasoning === "string" && delta.reasoning) ||
        "";
      const split = splitter.push(effectiveRaw);
      const media = [...extractMedia(delta), ...extractMedia(choice?.message)];
      const chunk: StreamChunk = {
        content: split.content || undefined,
        reasoning: (split.reasoning || fieldReasoning) || undefined,
        usage: evt?.usage
          ? {
              prompt: evt.usage.prompt_tokens ?? evt.usage.input_tokens,
              completion: evt.usage.completion_tokens ?? evt.usage.output_tokens,
            }
          : undefined,
      };
      if (media.length) chunk.media = media;
      if (toolAccum.size === 0) {
        const msgCalls = toolCallsFromMessage(choice?.message);
        if (msgCalls) chunk.toolCalls = msgCalls;
      }
      if (typeof delta.audio?.data === "string" && delta.audio.data) {
        chunk.audioData = delta.audio.data;
      }
      // Non-streamed fallback shape: audio may arrive on choice.message.
      const messageAudio = (choice?.message as { audio?: { data?: unknown } } | undefined)?.audio;
      if (!chunk.audioData && typeof messageAudio?.data === "string" && messageAudio.data) {
        chunk.audioData = messageAudio.data;
      }
      if (
        chunk.content ||
        chunk.reasoning ||
        chunk.usage ||
        chunk.media ||
        chunk.audioData ||
        chunk.toolCalls
      )
        yield chunk;
    }
    const tail = splitter.flush();
    if (tail.content || tail.reasoning) {
      yield { content: tail.content || undefined, reasoning: tail.reasoning || undefined };
    }
    if (toolAccum.size > 0) {
      yield { toolCalls: toolCallAccumRecords(toolAccum) };
    }
  },
};
