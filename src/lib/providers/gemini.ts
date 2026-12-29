import type { ProviderAdapter } from "./ProviderAdapter";
import { ensureOk, fetchVia, readSse } from "./http";

/**
 * Google Gemini adapter (generative language API, SSE streaming).
 * Parses `thought` parts (Gemini thinking models) separately from text.
 */
export const geminiAdapter: ProviderAdapter = {
  async fetchModels() {
    // The public Gemini API has a models.list endpoint, but it needs a key
    // header quirk per-surface; we return [] and let the registry's curated
    // defaults + manual entry cover it.
    return [];
  },

  async *streamChat(req) {
    const { provider, modelId } = req;
    const base = provider.baseUrl.replace(/\/$/, "");
    const url = `${base}/models/${modelId}:streamGenerateContent?alt=sse&key=${encodeURIComponent(provider.apiKey)}`;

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

    const res = await fetchVia(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json", ...provider.extraHeaders },
        body: JSON.stringify(body),
        signal: req.signal,
      },
      provider.useProxy,
    );
    await ensureOk(res);

    for await (const evt of readSse(res)) {
      const parts: any[] = evt?.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (typeof part.text !== "string") continue;
        if (part.thought) yield { reasoning: part.text };
        else yield { content: part.text };
      }
      const usage = evt?.usageMetadata;
      if (usage) {
        yield {
          usage: {
            prompt: usage.promptTokenCount,
            completion: usage.candidatesTokenCount,
          },
        };
      }
    }
  },
};
