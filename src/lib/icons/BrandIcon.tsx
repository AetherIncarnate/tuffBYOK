"use client";

import { useEffect, useState } from "react";
import type { ModelFamily } from "../models/detect";
import { useStore } from "@/store/useStore";
import { cn } from "@/lib/utils/cn";

/**
 * Brand logos via the Logo.dev CDN (https://logo.dev) — real, maintained
 * logos resolved by domain, instead of hand-drawn SVG approximations.
 *
 * URL shape: https://img.logo.dev/{domain}?token=…&size=…&format=webp
 * Requires a free publishable key in NEXT_PUBLIC_LOGO_DEV_TOKEN.
 * Without a token (or if a logo is missing), we fall back to a neutral
 * monogram tile — deliberately not a fake drawn logo.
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
  useGoogleLogo = false,
}: {
  family: ModelFamily;
  size?: number;
  className?: string;
  /** used for the fallback monogram initial on manual/generic model IDs */
  modelId?: string;
  /** render the Google "G" logo (google.com) instead of the Gemini logo (sign-in buttons) */
  useGoogleLogo?: boolean;
}) {
  const theme = useStore((s) => s.theme);
  const [failed, setFailed] = useState(false);
  const url =
    family === "google" && useGoogleLogo
      ? logoUrlForDomain("google.com", 96, theme === "dark")
      : logoUrlForFamily(family, 96, theme === "dark");
  // Reset failure state when the resolved logo changes (e.g. switching
  // to a manually-entered model ID) so the new logo gets a chance to load.
  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (url && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={`${modelId ?? (family === "google" && !useGoogleLogo ? "Gemini" : FAMILY_LABELS[family])} logo`}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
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
