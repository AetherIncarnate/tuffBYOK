import type { ProviderAdapter } from "./ProviderAdapter";
import { ensureOk, fetchVia, readSse } from "./http";
import { ProviderError } from "../errors";
import { inferCapabilities, supportsWebSearch } from "../models/detect";

/**
 * Google Gemini adapter (generative language API, SSE streaming).
 * Parses `thought` parts (Gemini thinking models) separately from text.
 * The API key travels in the x-goog-api-key header — never in the URL
 * (query strings leak into logs, history and referrer headers).
 */
export const geminiAdapter: ProviderAdapter = {
  async fetchModels(provider) {
    const base = provider.baseUrl.replace(/\/$/, "");
    const url = `${base}/models`;
    const res = await fetchVia(
      url,
      {
        method: "GET",
        headers: {
          "content-type": "application/json",
          ...(provider.apiKey ? { "x-goog-api-key": provider.apiKey } : {}),
          ...provider.extraHeaders,
        },
      },
      provider.useProxy,
    );
    await ensureOk(res);
    const json = await res.json();
    const list: any[] = Array.isArray(json?.models) ? json.models : [];
    return list
      .filter(
        (m) =>
          !Array.isArray(m.supportedGenerationMethods) ||
          m.supportedGenerationMethods.includes("generateContent"),
      )
      .map((m) =>
        inferCapabilities({
          id: String(m.name ?? "").replace(/^models\//, ""),
          name: m.displayName ? String(m.displayName) : undefined,
        }),
      )
      .filter((m) => m.id.length > 0);
  },

  async *streamChat(req) {
    const { provider, modelId } = req;
    const base = provider.baseUrl.replace(/\/$/, "");
    const url = `${base}/models/${modelId}:streamGenerateContent?alt=sse`;

    const contents = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => {
        const parts: any[] = [{ text: m.content }];
        if (m.images && m.images.length && m.role === "user") {
          for (const dataUrl of m.images) {
            const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
            if (match) {
              parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
            }
          }
        }
        return { role: m.role === "assistant" ? "model" : "user", parts };
      });

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: req.temperature ?? 0.7,
        ...(req.thinkingEnabled
          ? { thinkingConfig: { includeThoughts: true } }
          : {}),
      },
    };
    if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
    if (req.webSearch && supportsWebSearch("gemini", modelId)) {
      body.tools = [{ google_search: {} }];
    }

    const res = await fetchVia(
      url,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(provider.apiKey ? { "x-goog-api-key": provider.apiKey } : {}),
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
          evt.error?.message ?? "Gemini stream error",
          evt.error?.code ? Number(evt.error.code) || undefined : undefined,
          evt,
        );
      }
      const parts: any[] = evt?.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (part.functionCall) {
          yield {
            toolCalls: [
              {
                name: String(part.functionCall.name ?? "tool"),
                args:
                  part.functionCall.args != null
                    ? JSON.stringify(part.functionCall.args)
                    : undefined,
              },
            ],
          };
          continue;
        }
        if (part.functionResponse) {
          yield {
            toolCalls: [
              {
                name: String(part.functionResponse.name ?? "tool"),
                result: JSON.stringify(part.functionResponse.response ?? "").slice(0, 4000),
              },
            ],
          };
          continue;
        }
        const inline = part.inlineData ?? part.inline_data;
        if (inline?.data) {
          const mime: string = inline.mimeType ?? inline.mime_type ?? "image/png";
          const kind = mime.startsWith("audio/")
            ? ("audio" as const)
            : mime.startsWith("video/")
              ? ("video" as const)
              : ("image" as const);
          yield { media: [{ kind, dataUrl: `data:${mime};base64,${inline.data}`, mime }] };
          continue;
        }
        const file = part.fileData ?? part.file_data;
        if (file?.fileUri || file?.file_uri) {
          const mime: string | undefined = file.mimeType ?? file.mime_type;
          const uri: string = file.fileUri ?? file.file_uri;
          const kind = mime?.startsWith("video/")
            ? ("video" as const)
            : mime?.startsWith("audio/")
              ? ("audio" as const)
              : ("image" as const);
          yield { media: [{ kind, url: uri, mime }] };
          continue;
        }
        if (typeof part.text !== "string") continue;
        if (part.thought) yield { reasoning: part.text };
        else yield { content: part.text };
      }
      const usage = evt?.usageMetadata;
      if (usage) {
        // Thought tokens are billed as output on Gemini 2.5 models.
        let completion =
          (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
        if (!completion && typeof usage.totalTokenCount === "number") {
          completion = Math.max(
            0,
            usage.totalTokenCount - (usage.promptTokenCount ?? 0),
          );
        }
        yield {
          usage: {
            prompt: usage.promptTokenCount,
            completion,
          },
        };
      }
    }
  },
};
