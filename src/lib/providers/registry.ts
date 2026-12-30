import type { CustomEndpoint, ModelInfo, ProviderKind, ResolvedProvider } from "../types";
import { inferCapabilities } from "../models/detect";
import { isLoopbackUrl } from "./visibility";
import { pickProviderKeys } from "./keys";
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
  /** free/keyless use allowed, but a key unlocks paid models (Kilo) */
  keyOptional?: boolean;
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
      m("meta-llama/llama-3.2-3b-instruct:free"),
      m("google/gemini-2.0-flash-exp:free"),
    ],
  },
  {
    id: "arena",
    name: "Arena",
    kind: "openai",
    baseUrl: "https://api.arena.ai/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://platform.arena.ai/docs/api",
    keyHelpUrl: "https://platform.arena.ai/dashboard/keys",
    blurb: "Arena's own API (platform.arena.ai) — OpenAI-compatible chat + models endpoints, arena-auto routing and direct frontier models. Anthropic format also available at the root base URL.",
    defaultModels: [m("arena-auto", { reasoning: true })],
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
    id: "aihubmix",
    name: "AIHubMix",
    kind: "openai",
    baseUrl: "https://aihubmix.com/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.aihubmix.com",
    keyHelpUrl: "https://aihubmix.com",
    blurb: "Unified gateway for GPT-5, Claude, Gemini, DeepSeek, Qwen and more behind one sk- key, including the cost-first `auto` router model. If the primary domain is unreachable, the backup endpoint is api.inferera.com/v1.",
    defaultModels: [
      m("auto", { reasoning: true }),
      m("gpt-4o-mini"),
      m("gpt-4o"),
      m("claude-sonnet-4-5"),
      m("gemini-2.5-flash"),
    ],
  },
  {
    id: "kilo",
    name: "Kilo Gateway",
    kind: "openai",
    baseUrl: "https://ai-gateway.kilo.ai/api/v1",
    requiresKey: false,
    keyOptional: true,
    isRouter: true,
    docsUrl: "https://kilo.ai/docs/gateway",
    keyHelpUrl: "https://kilo.ai/",
    blurb: "One key, hundreds of models. Free models (:free IDs) work anonymously; add a Kilo key for paid models and higher limits.",
    defaultModels: [
      m("kilo-auto/free", { free: true }),
      m("google/gemma-4-26b-a4b-it:free"),
      m("z-ai/glm-5:free"),
      m("anthropic/claude-sonnet-4.5"),
      m("openai/gpt-5.4-mini"),
    ],
  },
  {
    id: "pollinations",
    name: "Pollinations",
    kind: "openai",
    baseUrl: "https://gen.pollinations.ai/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://gen.pollinations.ai/docs",
    keyHelpUrl: "https://enter.pollinations.ai/",
    blurb: "Open-source AI gateway with a free tier (Quest pollen, no card). Text, image, audio and video models behind one key.",
    defaultModels: [
      m("openai/gpt-oss-20b", { free: true }),
      m("deepseek/deepseek-v4-flash", { free: true }),
      m("z-ai/glm-5.3-flash", { free: true }),
      m("mistralai/mistral-large-3", { free: true }),
    ],
  },
  {
    id: "huggingface",
    name: "Hugging Face Router",
    kind: "openai",
    baseUrl: "https://router.huggingface.co/v1",
    requiresKey: true,
    docsUrl: "https://huggingface.co/docs/inference-providers",
    keyHelpUrl: "https://huggingface.co/settings/tokens",
    blurb: "HF Inference Providers router — free monthly credits on a free HF account, huge open-model catalog.",
    defaultModels: [
      m("meta-llama/Llama-3.3-70B-Instruct", { free: true }),
      m("Qwen/Qwen2.5-72B-Instruct", { free: true }),
      m("deepseek-ai/DeepSeek-R1-Distill-Qwen-32B", { free: true }),
    ],
  },
  {
    id: "cerebras",
    name: "Cerebras",
    kind: "openai",
    baseUrl: "https://api.cerebras.ai/v1",
    requiresKey: true,
    docsUrl: "https://inference-docs.cerebras.ai",
    keyHelpUrl: "https://cloud.cerebras.ai/",
    blurb: "Ultra-fast inference with a generous free tier for Llama/Qwen models.",
    defaultModels: [
      m("llama3.1-8b", { free: true }),
      m("llama-3.3-70b", { free: true }),
      m("qwen-3-32b", { free: true }),
    ],
  },
  {
    id: "sambanova",
    name: "SambaNova",
    kind: "openai",
    baseUrl: "https://api.sambanova.ai/v1",
    requiresKey: true,
    docsUrl: "https://docs.sambanova.ai",
    keyHelpUrl: "https://cloud.sambanova.ai/",
    blurb: "Fast hosted open models with a free tier.",
    defaultModels: [
      m("Meta-Llama-3.3-70B-Instruct", { free: true }),
      m("DeepSeek-R1-Distill-Llama-70B", { free: true }),
      m("Qwen2.5-72B-Instruct", { free: true }),
    ],
  },
  {
    id: "github",
    name: "GitHub Models",
    kind: "openai",
    baseUrl: "https://models.github.ai/inference",
    requiresKey: true,
    docsUrl: "https://docs.github.com/en/github-models",
    keyHelpUrl: "https://github.com/settings/tokens",
    blurb: "Free rate-limited access to GPT-4o-class models with a GitHub PAT, straight from your GitHub account.",
    defaultModels: [
      m("gpt-4o-mini", { free: true }),
      m("gpt-4o", { free: true }),
    ],
  },
  {
    id: "nvidia",
    name: "NVIDIA NIM",
    kind: "openai",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    requiresKey: true,
    docsUrl: "https://build.nvidia.com/llms.txt",
    keyHelpUrl: "https://build.nvidia.com/settings",
    blurb: "Free hosted NVIDIA NIM inference for prototyping — no credit card, capped by per-model rate limits (~40 req/min). One nvapi- key for the whole catalog: Llama, DeepSeek, Mistral, Nemotron and more. Trial use only per NVIDIA terms.",
    defaultModels: [
      m("meta/llama-3.3-70b-instruct", { free: true }),
      m("deepseek-ai/deepseek-v4.1-flash", { free: true }),
      m("nvidia/llama-3.1-70b-instruct", { free: true }),
    ],
  },
  {
    id: "requesty",
    name: "Requesty",
    kind: "openai",
    baseUrl: "https://router.requesty.ai/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.requesty.ai/features/free-models",
    keyHelpUrl: "https://app.requesty.ai/api-keys",
    blurb: "Gateway with a permanent free tier: 200 requests/day across $0 models (Nemotron 3 Ultra/Super, Gemma 4, Laguna…), no credit card, no expiry. EU endpoint: router.eu.requesty.ai.",
    defaultModels: [
      m("nvidia/nemotron-3-ultra-550b-a55b", { free: true }),
      m("nvidia/nemotron-3-super-120b-a12b", { free: true }),
      m("google/gemma-4-31b-it", { free: true }),
      m("poolside/laguna-m.1", { free: true }),
      m("mistral/leanstral-1-5", { free: true }),
    ],
  },
  {
    id: "vercel",
    name: "Vercel AI Gateway",
    kind: "openai",
    baseUrl: "https://ai-gateway.vercel.sh/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions",
    keyHelpUrl: "https://vercel.com/dashboard/ai-gateway/api-keys",
    blurb: "Every Vercel team gets $5/month of free AI Gateway credit for free-tier models (plus a few permanently $0 routes), then provider list rates. One key for 300+ models.",
    defaultModels: [
      m("nvidia/nemotron-3.5-lightning-free", { free: true }),
      m("reflection/beam-free", { free: true }),
      m("poolside/laguna-s-2.1-free", { free: true }),
      m("openai/gpt-oss-120b"),
    ],
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    kind: "openai",
    baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1",
    requiresKey: true,
    docsUrl: "https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/",
    keyHelpUrl: "https://dash.cloudflare.com/?to=/:account/ai/workers-ai",
    blurb: "10,000 Neurons free every day, forever, no credit card — Llama, Qwen, Gemma and GPT-OSS on the Cloudflare edge network. Key format: ACCOUNT_ID:API_TOKEN (paste both from the Workers AI dashboard as one colon-separated string).",
    defaultModels: [
      m("@cf/meta/llama-3.3-70b-instruct-fp8-fast", { free: true }),
      m("@cf/meta/llama-3.1-8b-instruct-fast", { free: true }),
      m("@cf/openai/gpt-oss-120b", { free: true }),
      m("@cf/qwen/qwen3-30b-a3b-fp8", { free: true }),
      m("@cf/google/gemma-4-26b-a4b-it", { free: true }),
    ],
  },
  {
    id: "dashscope",
    name: "Qwen Cloud (DashScope)",
    kind: "openai",
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    requiresKey: true,
    docsUrl: "https://www.alibabacloud.com/help/en/model-studio/first-api-call-to-qwen",
    keyHelpUrl: "https://modelstudio.console.alibabacloud.com/",
    blurb: "Alibaba Qwen API on the international (Singapore) endpoint. Activating Model Studio grants ~1M free tokens per model for 90 days with no card — after quota, usage bills pay-as-you-go, so keep an eye on the spend counters.",
    defaultModels: [
      m("qwen3.8-max", { free: true }),
      m("qwen4-35b-a3b", { free: true }),
      m("qwen3.8-flash", { free: true }),
    ],
  },
  {
    id: "siliconflow",
    name: "SiliconFlow",
    kind: "openai",
    baseUrl: "https://api.siliconflow.com/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.siliconflow.com/en/overview",
    keyHelpUrl: "https://cloud.siliconflow.com/account/ak",
    blurb: "Open-model gateway (Qwen, DeepSeek, GLM, Kimi). Small models are permanently free within rate limits and new accounts get starter credit. The .cn endpoint has the widest free set but needs mainland verification.",
    defaultModels: [
      m("Qwen/Qwen3-8B", { free: true }),
      m("Qwen/Qwen2.5-7B-Instruct", { free: true }),
      m("THUDM/glm-4-9b-chat", { free: true }),
      m("deepseek-ai/DeepSeek-R1"),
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
      m("gemini-2.5-flash", { contextLength: 1048576, free: true }),
      m("gemini-2.0-flash", { contextLength: 1048576, free: true }),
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
    blurb: "Mistral Large/Medium, Codestral, Magistral reasoning. Free Experiment tier on La Plateforme (rate-limited).",
    defaultModels: [
      m("mistral-large-latest", { free: true }),
      m("mistral-medium-latest", { free: true }),
      m("codestral-latest", { free: true }),
    ],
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
  {
    id: "together",
    name: "Together AI",
    kind: "openai",
    baseUrl: "https://api.together.xyz/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.together.ai/docs/openai-api-compatibility",
    keyHelpUrl: "https://api.together.ai/settings/api-keys",
    blurb: "Free signup credits. OpenAI-compatible chat plus image models (the FLUX family) on the same key.",
    defaultModels: [
      m("meta-llama/Llama-3.3-70B-Instruct-Turbo"),
      m("deepseek-ai/DeepSeek-V3"),
      m("Qwen/Qwen2.5-72B-Instruct-Turbo"),
      m("mistralai/Mistral-Small-24B-Instruct-2501"),
    ],
  },
  {
    id: "fireworks",
    name: "Fireworks AI",
    kind: "openai",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.fireworks.ai/",
    keyHelpUrl: "https://app.fireworks.ai/settings/users/api-keys",
    blurb: "Free signup credits. Fast serverless inference for open text and image models.",
    defaultModels: [
      m("accounts/fireworks/models/llama-v3p3-70b-instruct"),
      m("accounts/fireworks/models/deepseek-v3p0324"),
      m("accounts/fireworks/models/qwen3-30b-a3b"),
    ],
  },
  {
    id: "deepinfra",
    name: "DeepInfra",
    kind: "openai",
    baseUrl: "https://api.deepinfra.com/v1/openai",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://deepinfra.com/docs",
    keyHelpUrl: "https://deepinfra.com/dash/api_keys",
    blurb: "Pay-per-use with free starting credits. Text, image (FLUX) and audio (Whisper/TTS) models behind one OpenAI-compatible API.",
    defaultModels: [
      m("meta-llama/Llama-3.3-70B-Instruct-Turbo"),
      m("deepseek-ai/DeepSeek-V3"),
      m("Qwen/Qwen2.5-72B-Instruct-Turbo"),
    ],
  },
  {
    id: "nebius",
    name: "Nebius AI Studio",
    kind: "openai",
    baseUrl: "https://api.nebius.ai/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.nebius.ai/studio",
    keyHelpUrl: "https://console.nebius.ai/keys",
    blurb: "Free credits for new accounts. OpenAI-compatible text and image generation models.",
    defaultModels: [
      m("meta-llama/Meta-Llama-3.1-70B-Instruct"),
      m("deepseek-ai/DeepSeek-V3"),
      m("Qwen/Qwen2.5-72B-Instruct"),
    ],
  },
  {
    id: "chutes",
    name: "Chutes",
    kind: "openai",
    baseUrl: "https://api.chutes.ai/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://chutes.ai/docs",
    keyHelpUrl: "https://chutes.ai/app/api-keys",
    blurb: "Community-hosted inference with many free models, including image and video generation models.",
    defaultModels: [
      m("deepseek-ai/DeepSeek-V3"),
      m("meta-llama/Llama-3.3-70B-Instruct-Turbo"),
    ],
  },
  {
    id: "aimlapi",
    name: "AI/ML API",
    kind: "openai",
    baseUrl: "https://api.aimlapi.com/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://docs.aimlapi.com/",
    keyHelpUrl: "https://aimlapi.com/app/keys",
    blurb: "One aggregator key for 200+ text, image, video and music models. Free credits on signup.",
    defaultModels: [m("gpt-4o-mini"), m("meta-llama/Llama-3.3-70B-Instruct-Turbo")],
  },
  {
    id: "novita",
    name: "Novita AI",
    kind: "openai",
    baseUrl: "https://api.novita.ai/openai/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://novita.ai/docs",
    keyHelpUrl: "https://novita.ai/settings/key-management",
    blurb: "Free signup credits. 200+ text and image models via an OpenAI-compatible API.",
    defaultModels: [
      m("meta-llama/llama-3.3-70b-instruct"),
      m("deepseek-ai/DeepSeek-V3"),
    ],
  },
  {
    id: "replicate",
    name: "Replicate",
    kind: "openai",
    baseUrl: "https://api.replicate.com/v1",
    requiresKey: true,
    isRouter: true,
    docsUrl: "https://replicate.com/docs/reference/http",
    keyHelpUrl: "https://replicate.com/account/api-tokens",
    blurb: "OpenAI-compatible chat plus a huge media catalog (FLUX, video and audio models — many free or cheap community models).",
    defaultModels: [
      m("meta/meta-llama-3.1-70b-instruct"),
      m("deepseek-ai/deepseek-v3"),
    ],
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
    // Guard against poisoned persisted caches (entries without a string id)
    if (!mod || typeof mod.id !== "string" || mod.id.length === 0) continue;
    if (seen.has(mod.id)) {
      // A bundled default may know facts the live-synced entry lacks
      // (free-tier flag, catalog prices) — upgrade in place.
      const existing = out.find((x) => x.id === mod.id);
      if (existing && existing.free === undefined && mod.free !== undefined) {
        existing.free = mod.free;
      }
      if (
        existing &&
        existing.priceInputPer1M === undefined &&
        mod.priceInputPer1M !== undefined
      ) {
        existing.priceInputPer1M = mod.priceInputPer1M;
        existing.priceOutputPer1M = mod.priceOutputPer1M;
      }
      continue;
    }
    seen.add(mod.id);
    out.push(mod);
  }
  return out;
}

export interface SettingsSlice {
  apiKeys: Record<string, string>;
  secondaryApiKeys: Record<string, string>;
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
    const pickedCustom = pickProviderKeys(providerId, ep.apiKey, ep.secondaryApiKey);
    return {
      id: providerId,
      name: ep.name || "Custom router",
      kind: "custom",
      baseUrl: ep.baseUrl,
      apiKey: pickedCustom.apiKey,
      fallbackApiKey: pickedCustom.fallbackApiKey,
      apiKeyIndex: pickedCustom.apiKeyIndex,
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
  let baseUrl = def.baseUrl;
  const picked = pickProviderKeys(
    def.id,
    settings.apiKeys[def.id] ?? "",
    settings.secondaryApiKeys[def.id] ?? "",
  );
  let apiKey = picked.apiKey;
  let fallbackApiKey = picked.fallbackApiKey;
  if (def.id === "cloudflare") {
    // Key format: ACCOUNT_ID:API_TOKEN (the account id belongs in the URL).
    const sep = apiKey.indexOf(":");
    if (sep > 0) {
      baseUrl = baseUrl.replace("{account_id}", apiKey.slice(0, sep).trim());
      apiKey = apiKey.slice(sep + 1).trim();
    }
    if (fallbackApiKey) {
      const fsep = fallbackApiKey.indexOf(":");
      if (fsep > 0) fallbackApiKey = fallbackApiKey.slice(fsep + 1).trim();
    }
  }
  return {
    id: def.id,
    name: def.name,
    kind: def.kind,
    baseUrl,
    apiKey,
    fallbackApiKey,
    apiKeyIndex: picked.apiKeyIndex,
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
/** Local providers run on this machine: loopback base URLs (Ollama,
 *  LM Studio-style custom endpoints, LiteLLM on localhost, …). */
export function isLocalProvider(
  providerId: string,
  customEndpoints: CustomEndpoint[],
): boolean {
  const def = getProviderDef(providerId);
  if (def) return isLoopbackUrl(def.baseUrl);
  if (isCustomProviderId(providerId)) {
    const ep = customEndpoints.find((c) => customProviderId(c.id) === providerId);
    return ep ? isLoopbackUrl(ep.baseUrl) : false;
  }
  return false;
}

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
