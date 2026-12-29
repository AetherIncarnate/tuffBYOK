/**
 * Model- and provider-specific logo resolution (pure helpers, no DOM/store).
 *
 * BrandIcon tries candidates in order and falls through on load error:
 *   model logo domain → provider logo domain → family (creator) domain →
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
];

/** The logo.dev domain whose logo represents this *model* (not its maker),
 *  or undefined when the family/creator logo is the best available. */
export function modelLogoDomain(modelId: string | undefined | null): string | undefined {
  if (!modelId) return undefined;
  const bare = modelId.toLowerCase().split("/").pop() ?? modelId.toLowerCase();
  for (const [pattern, domain] of MODEL_LOGO_RULES) {
    if (pattern.test(bare)) return domain;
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
