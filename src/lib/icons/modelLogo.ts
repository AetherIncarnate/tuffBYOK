/**
 * Model- and provider-specific logo resolution (pure helpers, no DOM/store).
 *
 * BrandIcon tries candidates in order and falls through on load error:
 *   model logo domain → family (creator) domain → provider logo domain →
 *   derived provider domain → site favicon → monogram.
 * So Grok models show the Grok mark (grok.com) instead of the xAI "𝕏",
 * Claude models show claude.ai instead of Anthropic, Gemini already maps
 * to gemini.google.com, ChatGPT models show chatgpt.com, etc. Speculative
 * domains are safe: a logo.dev miss just advances to the next candidate.
 */

/** Ordered [pattern, domain] rules matched against the bare model id
 *  (router prefix stripped, lowercased). */
const MODEL_LOGO_RULES: Array<[RegExp, string]> = [
  [/grok/, "grok.com"],
  [/^chatgpt/, "chatgpt.com"],
  [/gemma/, "deepmind.google"],
  [/gemini/, "gemini.google.com"],
  [/(veo|imagen)/, "deepmind.google"],
  [/claude/, "claude.ai"],
  [/llama|llava/, "meta.ai"],
  [/^gpt-|^o[134](-|$)|codex|dall-e|sora|whisper/, "openai.com"],
  [/^phi[-_]|microsoft/, "microsoft.com"],
  [/command/, "cohere.com"],
  [/^titan|^nova/, "aws.amazon.com"],
  [/kimi|moonshot/, "moonshot.ai"],
  [/doubao/, "doubao.com"],
  [/^yi-|01ai/, "01.ai"],
  [/minimax/, "minimax.io"],
  [/^step-/, "stepfun.com"],
  [/hunyuan/, "tencent.com"],
  [/ernie/, "baidu.com"],
  [/baichuan/, "baichuan-ai.com"],
  [/sonar|perplexity/, "perplexity.ai"],
  [/hermes|nous/, "nousresearch.com"],
  [/sparkdesk|xfyun/, "xfyun.cn"],
  [/internlm/, "internlm.institute"],
  [/glm|chatglm/, "z.ai"],
  [/^devstral/, "mistral.ai"],
  [/(^aya|^rerank|c4ai)/, "cohere.com"],
  [/jamba|jurassic/, "ai21.com"],
  [/^solar/, "upstage.ai"],
  [/exaone/, "lg.com"],
  [/falcon/, "falconllm.com"],
  [/starcoder/, "bigcode-project.org"],
  [/zephyr/, "huggingface.co"],
  [/tulu|olmo|molmo/, "allenai.org"],
  [/cogito/, "deepcogito.com"],
  [/(codegeex|cogview|cogvideo)/, "z.ai"],
  [/^mercury/, "inceptionlabs.ai"],
  [/(^cosmos|fugatto)/, "nvidia.com"],
  [/granite|instructlab/, "ibm.com"],
  [/voyage/, "voyageai.com"],
  [/jina/, "jina.ai"],
  [/nomic/, "nomic.ai"],
  [/arctic/, "snowflake.com"],
  [/skywork/, "skywork.ai"],
  [/minicpm/, "modelbest.cn"],
  [/intern-s/, "internlm.institute"],
  [/seed-oss/, "doubao.com"],
  [/wenxin/, "baidu.com"],
  [/hailuo|abab/, "minimax.io"],
  [/^vidu/, "vidu.com"],
  [/pixverse/, "pixverse.ai"],
  [/(^|\/)flux/, "blackforestlabs.ai"],
  [/(^stable|stability|sdxl|sd3)/, "stability.ai"],
  [/midjourney/, "midjourney.com"],
  [/ideogram/, "ideogram.ai"],
  [/recraft/, "recraft.ai"],
  [/eleven/, "elevenlabs.io"],
  [/suno/, "suno.com"],
  [/^udio/, "udio.com"],
  [/^luma/, "lumalabs.ai"],
  [/kling/, "klingai.com"],
  [/^pika/, "pika.art"],
  [/(runway|gen4|gen-3|gen-4)/, "runwayml.com"],
  [/(palm|bard)/, "gemini.google.com"],
  [/dolphin/, "nousresearch.com"],
];

/** The logo.dev domain whose logo represents this *model* (not its maker),
 *  or undefined when the family/creator logo is the best available. */
export function modelLogoDomain(modelId: string | undefined | null): string | undefined {
  if (!modelId) return undefined;
  const full = modelId.toLowerCase();
  const bare = full.split("/").pop() ?? full;
  for (const [pattern, domain] of MODEL_LOGO_RULES) {
    // Bare id first (router prefix stripped); full id as a backstop for
    // routing segments like "fal-ai/flux/schnell" where the brand sits in
    // a middle segment.
    if (pattern.test(bare) || pattern.test(full)) return domain;
  }
  return undefined;
}

/** Curated logo.dev domain for every built-in provider id. Custom
 *  endpoints (`custom:<id>`) have no brand domain — BrandIcon falls back
 *  to the endpoint's own favicon for those. */
export const PROVIDER_LOGO_DOMAINS: Record<string, string> = {
  openrouter: "openrouter.ai",
  arena: "arena.ai",
  literouter: "literouter.com",
  linkapi: "linkapi.ai",
  aihubmix: "aihubmix.com",
  kilo: "kilo.ai",
  pollinations: "pollinations.ai",
  huggingface: "huggingface.co",
  cerebras: "cerebras.ai",
  sambanova: "sambanova.ai",
  github: "github.com",
  nvidia: "nvidia.com",
  requesty: "requesty.ai",
  vercel: "vercel.com",
  cloudflare: "cloudflare.com",
  dashscope: "alibabacloud.com",
  siliconflow: "siliconflow.com",
  openai: "openai.com",
  anthropic: "anthropic.com",
  gemini: "gemini.google.com",
  xai: "x.ai",
  deepseek: "deepseek.com",
  groq: "groq.com",
  mistral: "mistral.ai",
  ollama: "ollama.com",
  together: "together.ai",
  fireworks: "fireworks.ai",
  deepinfra: "deepinfra.com",
  nebius: "nebius.com",
  chutes: "chutes.ai",
  aimlapi: "aimlapi.com",
  novita: "novita.ai",
  replicate: "replicate.com",
};

export function providerLogoDomain(providerId: string | undefined | null): string | undefined {
  if (!providerId) return undefined;
  return PROVIDER_LOGO_DOMAINS[providerId];
}

const STRIPPABLE_SUBDOMAINS = new Set([
  "www",
  "api",
  "router",
  "gen",
  "ai-gateway",
  "platform",
  "console",
  "docs",
  "developers",
]);

/** Best-effort registrable domain from a provider base URL, e.g.
 *  https://ai-gateway.kilo.ai/api/v1 → kilo.ai. Used as a logo.dev
 *  candidate after the curated provider domain. */
export function domainFromBaseUrl(baseUrl: string | undefined | null): string | undefined {
  if (!baseUrl) return undefined;
  try {
    const host = new URL(baseUrl).hostname;
    const parts = host.split(".").filter(Boolean);
    while (parts.length > 2 && STRIPPABLE_SUBDOMAINS.has(parts[0])) parts.shift();
    return parts.join(".") || undefined;
  } catch {
    return undefined;
  }
}

/** The endpoint/provider site's own favicon (Google's favicon service) —
 *  the last-resort real image when logo.dev has no brand logo. Loopback
 *  hosts are skipped (no meaningful public favicon). */
export function faviconUrlForBaseUrl(baseUrl: string | undefined | null): string | null {
  if (!baseUrl) return null;
  try {
    const host = new URL(baseUrl).hostname;
    if (!host || /localhost|127\.0\.0\.1|^\[::1\]$/.test(host)) return null;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
  } catch {
    return null;
  }
}
