import type { CustomEndpoint, ModelInfo, ProviderKind, ResolvedProvider } from "../types";
import { inferCapabilities } from "../models/detect";
import type { ProviderAdapter } from "./ProviderAdapter";
import { openAICompatAdapter } from "./openaiCompat";
import { anthropicAdapter } from "./anthropic";
import { geminiAdapter } from "./gemini";

export interface ProviderDef {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  requiresKey: boolean;
  isRouter?: boolean;
  docsUrl: string;
  keyHelpUrl?: string;
  blurb: string;
  defaultModels: ModelInfo[];
}

const m = (id: string, extra?: Partial<ModelInfo>): ModelInfo =>
  inferCapabilities({ id, ...extra });

export const PROVIDERS: ProviderDef[] = [
  {
    id: "openrouter",
    name: "OpenRouter",
    kind: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://openrouter.ai/docs",
    keyHelpUrl: "https://openrouter.ai/keys",
    blurb: "One key, 300+ models from every lab. Live catalog sync with pricing.",
    defaultModels: [
      m("anthropic/claude-sonnet-4"),
      m("openai/gpt-4o"),
      m("google/gemini-2.5-pro"),
      m("deepseek/deepseek-r1"),
      m("x-ai/grok-4"),
    ],
  },
  {
    id: "literouter",
    name: "LiteRouter",
    kind: "openai",
    baseUrl: "https://api.literouter.com/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.literouter.com/endpoints",
    keyHelpUrl: "https://literouter.com/",
    blurb: "One API for 400+ models (DeepSeek, GLM, Claude, Gemini…). Free tier on free models; keys start with lr_sk_.",
    defaultModels: [
      m("glm-5.2"),
      m("deepseek-flash:free"),
      m("deepseek-v3.2:free"),
    ],
  },
  {
    id: "linkapi",
    name: "LinkAPI",
    kind: "openai",
    baseUrl: "https://api.linkapi.ai/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://home.linkapi.ai/",
    keyHelpUrl: "https://linkapi.ai/",
    blurb: "Global AI API aggregation gateway (US direct endpoint). OpenAI-compatible chat + Responses routes.",
    defaultModels: [
      m("gpt-4o-mini"),
      m("gpt-4o"),
      m("claude-sonnet-4-5"),
      m("gemini-2.5-pro"),
    ],
  },
  {
    id: "openai",
    name: "OpenAI",
    kind: "openai",
    baseUrl: "https://api.openai.com/v1",
    requiresKey: true,
    docsUrl: "https://platform.openai.com/docs",
    keyHelpUrl: "https://platform.openai.com/api-keys",
    blurb: "GPT-4o, o-series reasoning models, GPT-5 and more.",
    defaultModels: [
      m("gpt-4o", { contextLength: 128000 }),
      m("gpt-4o-mini", { contextLength: 128000 }),
      m("o3", { contextLength: 200000 }),
      m("o4-mini", { contextLength: 200000 }),
      m("gpt-4.5-preview", { contextLength: 128000 }),
      m("gpt-image-1"),
      m("dall-e-3"),
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    kind: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    requiresKey: true,
    docsUrl: "https://docs.anthropic.com",
    keyHelpUrl: "https://console.anthropic.com/settings/keys",
    blurb: "Claude Sonnet/Opus with extended thinking — sent with the direct-browser-access header.",
    defaultModels: [
      m("claude-sonnet-4-20250514", { contextLength: 200000 }),
      m("claude-3-7-sonnet-20250219", { contextLength: 200000 }),
      m("claude-3-5-haiku-20241022", { contextLength: 200000 }),
      m("claude-opus-4-20250514", { contextLength: 200000 }),
    ],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    kind: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    requiresKey: true,
    docsUrl: "https://ai.google.dev/gemini-api/docs",
    keyHelpUrl: "https://aistudio.google.com/apikey",
    blurb: "Gemini 2.5 Pro/Flash with thinking parts, huge context.",
    defaultModels: [
      m("gemini-2.5-pro", { contextLength: 1048576 }),
      m("gemini-2.5-flash", { contextLength: 1048576 }),
      m("gemini-2.0-flash", { contextLength: 1048576 }),
      m("gemini-2.5-flash-image", { contextLength: 32768 }),
    ],
  },
  {
    id: "xai",
    name: "xAI (Grok)",
    kind: "openai",
    baseUrl: "https://api.x.ai/v1",
    requiresKey: true,
    docsUrl: "https://docs.x.ai",
    keyHelpUrl: "https://console.x.ai/team/default/api-keys",
    blurb: "Grok models via the OpenAI-compatible API.",
    defaultModels: [m("grok-4"), m("grok-3"), m("grok-3-mini")],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    kind: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    requiresKey: true,
    docsUrl: "https://api-docs.deepseek.com",
    keyHelpUrl: "https://platform.deepseek.com/api_keys",
    blurb: "DeepSeek-V3 chat and DeepSeek-R1 reasoning (think-tags parsed for you).",
    defaultModels: [
      m("deepseek-chat", { contextLength: 64000 }),
      m("deepseek-reasoner", { contextLength: 64000 }),
    ],
  },
  {
    id: "groq",
    name: "Groq",
    kind: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    requiresKey: true,
    docsUrl: "https://console.groq.com/docs",
    keyHelpUrl: "https://console.groq.com/keys",
    blurb: "Blazing-fast Llama, Qwen, DeepSeek and Gemma inference.",
    defaultModels: [
      m("llama-3.3-70b-versatile"),
      m("llama-3.1-8b-instant"),
      m("deepseek-r1-distill-llama-70b"),
      m("qwen-qwq-32b"),
    ],
  },
  {
    id: "mistral",
    name: "Mistral",
    kind: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    requiresKey: true,
    docsUrl: "https://docs.mistral.ai",
    keyHelpUrl: "https://console.mistral.ai/api-keys",
    blurb: "Mistral Large/Medium, Codestral, Magistral reasoning.",
    defaultModels: [m("mistral-large-latest"), m("mistral-medium-latest"), m("codestral-latest")],
  },
  {
    id: "ollama",
    name: "Ollama (local)",
    kind: "openai",
    baseUrl: "http://localhost:11434/v1",
    requiresKey: false,
    docsUrl: "https://github.com/ollama/ollama",
    blurb: "Local models on your machine. Run `ollama serve` — note browsers may need OLLAMA_ORIGINS set.",
    defaultModels: [m("llama3.1"), m("qwen2.5"), m("deepseek-r1")],
  },
];

export function getProviderDef(id: string): ProviderDef | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

export function customProviderId(endpointId: string): string {
  return `custom:${endpointId}`;
}

export function isCustomProviderId(id: string): boolean {
  return id.startsWith("custom:");
}

/** Merge built-in defaults with any live-synced catalog. */
export function modelsForProvider(
  providerId: string,
  cache: Record<string, ModelInfo[]>,
): ModelInfo[] {
  const live = cache[providerId] ?? [];
  const defs = getProviderDef(providerId)?.defaultModels ?? [];
  const seen = new Set<string>();
  const out: ModelInfo[] = [];
  for (const mod of [...live, ...defs]) {
    if (seen.has(mod.id)) continue;
    seen.add(mod.id);
    out.push(mod);
  }
  return out;
}

export interface SettingsSlice {
  apiKeys: Record<string, string>;
  customEndpoints: CustomEndpoint[];
  proxyByProvider: Record<string, boolean>;
}

/** Build the runtime config for a provider id (built-in or custom endpoint). */
export function resolveProvider(
  providerId: string,
  settings: SettingsSlice,
): ResolvedProvider | null {
  if (isCustomProviderId(providerId)) {
    const endpointId = providerId.slice("custom:".length);
    const ep = settings.customEndpoints.find((e) => e.id === endpointId);
    if (!ep) return null;
    let extraHeaders: Record<string, string> | undefined;
    if (ep.headers?.trim()) {
      try {
        const parsed = JSON.parse(ep.headers);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          extraHeaders = Object.fromEntries(
            Object.entries(parsed).map(([k, v]) => [k, String(v)]),
          );
        }
      } catch {
        /* invalid JSON headers are ignored; UI validates on save */
      }
    }
    return {
      id: providerId,
      name: ep.name || "Custom router",
      kind: "custom",
      baseUrl: ep.baseUrl,
      apiKey: ep.apiKey,
      useProxy: ep.useProxy,
      extraHeaders,
      isRouter: true,
      isCustom: true,
    };
  }

  const def = getProviderDef(providerId);
  if (!def) return null;
  const extraHeaders: Record<string, string> = {};
  if (def.id === "openrouter" && typeof window !== "undefined") {
    extraHeaders["HTTP-Referer"] = window.location.origin;
    extraHeaders["X-Title"] = "TuffBYOK";
  }
  return {
    id: def.id,
    name: def.name,
    kind: def.kind,
    baseUrl: def.baseUrl,
    apiKey: settings.apiKeys[def.id] ?? "",
    useProxy: !!settings.proxyByProvider[def.id],
    extraHeaders,
    isRouter: !!def.isRouter,
    isCustom: false,
    docsUrl: def.docsUrl,
    keyHelpUrl: def.keyHelpUrl,
  };
}

export function adapterFor(provider: ResolvedProvider): ProviderAdapter {
  switch (provider.kind) {
    case "anthropic":
      return anthropicAdapter;
    case "gemini":
      return geminiAdapter;
    default:
      return openAICompatAdapter;
  }
}

/** All selectable provider ids: built-ins + custom endpoints. */
export function allProviderIds(settings: SettingsSlice): string[] {
  return [
    ...PROVIDERS.map((p) => p.id),
    ...settings.customEndpoints.map((e) => customProviderId(e.id)),
  ];
}

export function providerDisplayName(
  providerId: string,
  settings: SettingsSlice,
): string {
  return resolveProvider(providerId, settings)?.name ?? providerId;
}
