import type { ModelInfo } from "../types";

export type ModelFamily =
  | "openai"
  | "anthropic"
  | "claude"
  | "google"
  | "xai"
  | "deepseek"
  | "groq"
  | "mistral"
  | "meta"
  | "qwen"
  | "ollama"
  | "openrouter"
  | "literouter"
  | "linkapi"
  | "pollinations"
  | "kilo"
  | "huggingface"
  | "cerebras"
  | "sambanova"
  | "github"
  | "arena"
  | "aihubmix"
  | "nvidia"
  | "requesty"
  | "vercel"
  | "cloudflare"
  | "dashscope"
  | "siliconflow"
  | "zhipu"
  | "together"
  | "fireworks"
  | "deepinfra"
  | "nebius"
  | "chutes"
  | "aimlapi"
  | "novita"
  | "replicate"
  | "generic";

/** Detect the model *family* from a model id — works through routers too,
 *  e.g. `anthropic/claude-3.7-sonnet` via OpenRouter → "anthropic". */
export function detectFamily(modelId: string): ModelFamily {
  if (typeof modelId !== "string" || modelId.length === 0) return "generic";
  const id = modelId.toLowerCase();
  // Strip router prefix segments like "anthropic/" "openrouter/" "meta-llama/"
  const bare = id.split("/").pop() ?? id;
  const hay = `${id} ${bare}`;
  if (/aihubmix/.test(hay)) return "aihubmix";
  if (/nvidia|nemotron/.test(hay)) return "nvidia";
  if (/requesty/.test(hay)) return "requesty";
  if (/vercel/.test(hay)) return "vercel";
  if (/cloudflare|@cf\//.test(hay)) return "cloudflare";
  if (/dashscope/.test(hay)) return "dashscope";
  if (/siliconflow/.test(hay)) return "siliconflow";
  if (/together/.test(hay)) return "together";
  if (/fireworks/.test(hay)) return "fireworks";
  if (/deepinfra/.test(hay)) return "deepinfra";
  if (/nebius/.test(hay)) return "nebius";
  if (/chutes/.test(hay)) return "chutes";
  if (/aimlapi|ai-ml/.test(hay)) return "aimlapi";
  if (/novita/.test(hay)) return "novita";
  if (/replicate/.test(hay)) return "replicate";
  // Claude gets its own family so models show the Claude logo (claude.ai),
  // not the Anthropic company logo — including manual/router model IDs.
  if (/claude/.test(hay)) return "claude";
  if (/anthropic/.test(hay)) return "anthropic";
  if (/glm|chatglm|zhipu|codegeex|cogview|cogvideo/.test(hay)) return "zhipu";
  if (/gpt-|gpt4|gpt5|\bo1\b|\bo3\b|\bo4\b|chatgpt|codex|whisper/.test(hay)) return "openai";
  if (/gemini|gemma|google|palm|bison|veo|imagen/.test(hay)) return "google";
  if (/grok|xai/.test(hay)) return "xai";
  if (/deepseek/.test(hay)) return "deepseek";
  if (/qwen|qwq|tongyi/.test(hay)) return "qwen";
  if (/mistral|mixtral|codestral|magistral|ministral|devstral/.test(hay)) return "mistral";
  if (/llama|meta-llama|llava/.test(hay)) return "meta";
  if (/literouter/.test(hay)) return "literouter";
  if (/linkapi/.test(hay)) return "linkapi";
  if (/pollinations/.test(hay)) return "pollinations";
  if (/kilo/.test(hay)) return "kilo";
  if (/cerebras/.test(hay)) return "cerebras";
  if (/sambanova/.test(hay)) return "sambanova";
  if (/huggingface/.test(hay)) return "huggingface";
  if (/\barena\b|arena-auto|arena-router/.test(hay)) return "arena";
  if (/openrouter/.test(hay)) return "openrouter";
  return "generic";
}

/** Detect whether a model id belongs to the Groq-hosted family set. */
export function isGroqModel(modelId: string): boolean {
  return /llama|mixtral|gemma|qwen|deepseek|whisper/.test(modelId.toLowerCase());
}

const REASONING_PATTERNS = [
  /reason|thinking|think|deepseek-r1|\br1\b|qwq|o1|o3|o4|magistral|grok-4|claude-3-7|claude-sonnet-4|gemini-2\.5|exo|phind|sonar-reasoning|skywork|glm-z|kimi-k2-thinking/,
];
const VISION_PATTERNS = [
  /gpt-4o|gpt-4\.5|gpt-5|claude-3|claude-sonnet-4|claude-opus-4|gemini|gemma-3|vision|vl-|llava|pixtral|mistral-large|mistral-medium|grok-4|grok-vision|qwen.*vl|qvq|llama-3\.2|llama-4|gpt-4-turbo/,
];

const FREE_ID_PATTERNS = [/:free\b/, /-free\b/, /\bfree\b/];
const ZERO_PRICING = /^\$0(?:\.0+)?\s*\/\s*\$0(?:\.0+)?/;

export function isFreeModel(m: ModelInfo): boolean {
  if (!m || typeof m !== "object") return false;
  if (m.free !== undefined) return m.free;
  if (m.priceInputPer1M === 0 && m.priceOutputPer1M === 0) return true;
  if (typeof m.id !== "string") return false;
  const id = m.id.toLowerCase();
  if (FREE_ID_PATTERNS.some((r) => r.test(id))) return true;
  if (m.pricing && ZERO_PRICING.test(m.pricing.trim())) return true;
  return false;
}

export function inferCapabilities(m: ModelInfo): ModelInfo {
  const id = typeof m?.id === "string" ? m.id.toLowerCase() : "";
  return {
    ...m,
    reasoning: m.reasoning ?? REASONING_PATTERNS.some((r) => r.test(id)),
    vision: m.vision ?? VISION_PATTERNS.some((r) => r.test(id)),
    free: isFreeModel(m),
  };
}

export function capabilityPills(m?: ModelInfo): string[] {
  if (!m) return [];
  const pills: string[] = [];
  if (m.reasoning) pills.push("Reasoning");
  if (m.vision) pills.push("Vision");
  if (m.contextLength && m.contextLength >= 200_000) pills.push("200K+");
  else if (m.contextLength && m.contextLength >= 128_000) pills.push("128K");
  return pills;
}

/** Best-effort parameter count (billions) parsed from a model id/name,
 *  e.g. "llama-3.3-70b-instruct" → 70, "gpt-oss-120b" → 120. First match
 *  wins (total params for MoE ids like qwen3-30b-a3b). */
export function parseParamBillions(modelId: string, name?: string): number | undefined {
  const hay = `${typeof modelId === "string" ? modelId : ""} ${name ?? ""}`.toLowerCase();
  const m = hay.match(/(\d+(?:\.\d+)?)\s?b(?=[^a-z0-9]|$)/i);
  return m ? parseFloat(m[1]) : undefined;
}

/** Whether this provider+model supports server-side web search via the
 *  params the adapters send. Conservative gates — only routes with a
 *  documented, stable param shape, so enabling the toggle never breaks
 *  an unsupported provider (adapters simply omit the params). */
export function supportsWebSearch(providerId: string | undefined, modelId: string): boolean {
  const id = typeof modelId === "string" ? modelId.toLowerCase() : "";
  if (!id) return false;
  switch (providerId) {
    case "openrouter":
      return true;
    case "anthropic":
      return /claude-(3-5|3-7|sonnet-4|opus-4|haiku-4)/.test(id);
    case "gemini":
      return id.includes("gemini-2");
    case "openai":
      return id.includes("search-preview");
    case "xai":
      return id.includes("grok-4") || id.includes("grok-3");
    default:
      return false;
  }
}

export function isFastModel(modelId: string): boolean {
  if (typeof modelId !== "string") return false;
  return /flash|haiku|mini|nano|instant|speed|turbo|8b|7b|small/.test(modelId.toLowerCase());
}

export function formatContext(n?: number): string | undefined {
  if (!n) return undefined;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M ctx`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K ctx`;
  return `${n} ctx`;
}

/** Image-generation models (route to /images/generations or media chat calls). */
const IMAGE_MODEL_PATTERNS = [
  /gpt-image/, /dall-e/, /imagen/, /flux/, /ideogram/, /recraft/,
  /midjourney/, /stable-diffusion/, /sdxl/, /nano-banana/,
  /gemini-[\w.-]*image/, /image-(?:gen|generation|preview)/, /seedream/, /qwen-image/,
  /hidream/, /z-image/, /kolors/, /lumina/, /leonardo/, /playground/,
];
export function isImageModel(modelId: string): boolean {
  const id = modelId.toLowerCase();
  return IMAGE_MODEL_PATTERNS.some((r) => r.test(id));
}

/** Audio-output models — chat requests must include the audio modality
 *  (e.g. Lyria on OpenRouter 400s without `modalities: ["text", "audio"]`
 *  and `stream: true`). */
export function isAudioOutputModel(modelId: string): boolean {
  return /lyria|audio-preview|-tts(?:-|$)|text-to-speech/.test(modelId.toLowerCase());
}

/** Video-generation models (playback supported when a URL/data part returns). */
export function isVideoModel(modelId: string): boolean {
  return /sora|veo|kling|runway|pika|luma|video|seedance|mochi|pixverse|vidu|hailuo/.test(modelId.toLowerCase());
}
