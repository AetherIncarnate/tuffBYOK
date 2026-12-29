"use client";

import { useEffect, useMemo, useState } from "react";
import type { ModelFamily } from "../models/detect";
import { useStore } from "@/store/useStore";
import { cn } from "@/lib/utils/cn";
import {
  domainFromBaseUrl,
  faviconUrlForBaseUrl,
  modelLogoDomain,
  providerLogoDomain,
} from "./modelLogo";

/**
 * Brand logos via the Logo.dev CDN (https://logo.dev) — real, maintained
 * logos resolved by domain, instead of hand-drawn SVG approximations.
 *
 * Candidates are tried in order, advancing on load error:
 *   1. the model's own logo domain (grok.com for Grok, claude.ai for
 *      Claude, chatgpt.com for ChatGPT, …) — see modelLogo.ts
 *   2. the model family's (creator's) logo domain
 *   3. the provider's logo domain
 *   4. the registrable domain derived from the provider base URL
 *   5. the provider site's own favicon
 *   6. a neutral monogram tile (deliberately not a fake drawn logo)
 *
 * URL shape: https://img.logo.dev/{domain}?token=…&size=…&format=webp
 * Requires a free publishable key in NEXT_PUBLIC_LOGO_DEV_TOKEN.
 */
const FAMILY_DOMAINS: Partial<Record<ModelFamily, string>> = {
  openai: "openai.com",
  anthropic: "anthropic.com",
  claude: "claude.ai",
  google: "gemini.google.com",
  xai: "x.ai",
  deepseek: "deepseek.com",
  groq: "groq.com",
  mistral: "mistral.ai",
  meta: "meta.com",
  qwen: "qwen.ai",
  ollama: "ollama.com",
  zhipu: "z.ai",
  openrouter: "openrouter.ai",
  literouter: "literouter.com",
  linkapi: "linkapi.ai",
  pollinations: "pollinations.ai",
  kilo: "kilo.ai",
  huggingface: "huggingface.co",
  cerebras: "cerebras.ai",
  sambanova: "sambanova.ai",
  github: "github.com",
  arena: "arena.ai",
  aihubmix: "aihubmix.com",
  nvidia: "nvidia.com",
  requesty: "requesty.ai",
  vercel: "vercel.com",
  cloudflare: "cloudflare.com",
  dashscope: "alibabacloud.com",
  siliconflow: "siliconflow.com",
  together: "together.ai",
  fireworks: "fireworks.ai",
  deepinfra: "deepinfra.com",
  nebius: "nebius.com",
  chutes: "chutes.ai",
  aimlapi: "aimlapi.com",
  novita: "novita.ai",
  replicate: "replicate.com",
};

const FAMILY_LABELS: Record<ModelFamily, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  claude: "Claude",
  google: "Google",
  xai: "xAI",
  deepseek: "DeepSeek",
  groq: "Groq",
  mistral: "Mistral",
  meta: "Meta",
  qwen: "Qwen",
  ollama: "Ollama",
  zhipu: "GLM",
  openrouter: "OpenRouter",
  literouter: "LiteRouter",
  linkapi: "LinkAPI",
  pollinations: "Pollinations",
  kilo: "Kilo",
  huggingface: "Hugging Face",
  cerebras: "Cerebras",
  sambanova: "SambaNova",
  github: "GitHub",
  arena: "Arena",
  aihubmix: "AIHubMix",
  nvidia: "NVIDIA",
  requesty: "Requesty",
  vercel: "Vercel",
  cloudflare: "Cloudflare",
  dashscope: "DashScope",
  siliconflow: "SiliconFlow",
  together: "Together AI",
  fireworks: "Fireworks",
  deepinfra: "DeepInfra",
  nebius: "Nebius",
  chutes: "Chutes",
  aimlapi: "AI/ML API",
  novita: "Novita",
  replicate: "Replicate",
  generic: "Model",
};

// Publishable keys are designed to ship in client code. The env var always
// wins; the fallback keeps logos working out-of-the-box for this deployment.
const TOKEN = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN || "pk_DMjYXh6LR8GusyUcqmSfmg";

function logoUrlForDomain(domain: string, size = 96, dark = true): string | null {
  if (!domain || !TOKEN) return null;
  const params = new URLSearchParams({
    token: TOKEN,
    size: String(size),
    format: "webp",
  });
  // Ask logo.dev for the variant designed for dark backgrounds (e.g. xAI's
  // white mark) when the app is in dark mode.
  if (dark) params.set("theme", "dark");
  return `https://img.logo.dev/${domain}?${params.toString()}`;
}

export function logoUrlForFamily(family: ModelFamily, size = 96, dark = true): string | null {
  const domain = FAMILY_DOMAINS[family];
  return domain ? logoUrlForDomain(domain, size, dark) : null;
}

/** True when real logo.dev logos will render (token configured). */
export const hasLogoDevToken = TOKEN.length > 0;

export function BrandIcon({
  family,
  size = 18,
  className,
  modelId,
  providerId,
  providerBaseUrl,
  useGoogleLogo = false,
}: {
  family: ModelFamily;
  size?: number;
  className?: string;
  /** used for model-specific logos (e.g. grok.com for Grok models) and
   *  the fallback monogram initial on manual/generic model IDs */
  modelId?: string;
  /** provider id (e.g. "xai", "custom:<endpointId>") — enables the
   *  provider logo domain and site-favicon fallbacks */
  providerId?: string;
  /** provider base URL — enables derived-domain and favicon candidates */
  providerBaseUrl?: string;
  /** render the Google "G" logo (google.com) instead of the Gemini logo (sign-in buttons) */
  useGoogleLogo?: boolean;
}) {
  const theme = useStore((s) => s.theme);
  const candidates = useMemo(() => {
    const dark = theme === "dark";
    const urls: string[] = [];
    const seen = new Set<string>();
    const pushDomain = (d: string | undefined | null) => {
      if (!d || seen.has(d)) return;
      seen.add(d);
      const u = logoUrlForDomain(d, 96, dark);
      if (u) urls.push(u);
    };
    const pushUrl = (u: string | null) => {
      if (!u || seen.has(u)) return;
      seen.add(u);
      urls.push(u);
    };
    if (useGoogleLogo) {
      pushDomain("google.com");
      return urls;
    }
    const favicon = faviconUrlForBaseUrl(providerBaseUrl);
    // Precedence: model logo → creator (family) logo → provider logo →
    // derived provider domain → provider site favicon.
    pushDomain(modelLogoDomain(modelId));
    pushDomain(FAMILY_DOMAINS[family]);
    pushDomain(providerLogoDomain(providerId));
    pushDomain(domainFromBaseUrl(providerBaseUrl));
    pushUrl(favicon);
    return urls;
  }, [family, modelId, providerId, providerBaseUrl, useGoogleLogo, theme]);

  const [stage, setStage] = useState(0);
  // Reset the candidate walk whenever the resolved set changes (e.g.
  // switching models) so the new primary logo gets a chance to load.
  useEffect(() => {
    setStage(0);
  }, [candidates]);

  const url = candidates[stage];
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={`${modelId ?? (family === "google" && !useGoogleLogo ? "Gemini" : FAMILY_LABELS[family])} logo`}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setStage((s) => s + 1)}
        className={cn("shrink-0 rounded-[22%] object-contain", className)}
        style={{ width: size, height: size }}
      />
    );
  }

  // Neutral monogram fallback (no token configured, or logo missing).
  // For manual/generic model IDs, initial from the model ID itself.
  const label = FAMILY_LABELS[family];
  const initial =
    family === "generic" && typeof modelId === "string" && modelId.length > 0
      ? (modelId.split("/").pop() ?? modelId).replace(/^[^a-zA-Z0-9]+/, "").charAt(0).toUpperCase() || "M"
      : label.charAt(0);
  return (
    <span
      title={modelId ?? label}
      aria-label={modelId ?? label}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[22%] border border-white/[0.08] bg-white/[0.06] font-semibold text-zinc-300 dark:border-white/[0.08]",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.52) }}
    >
      {initial}
    </span>
  );
}
