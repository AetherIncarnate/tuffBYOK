"use client";

import { useState } from "react";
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
  google: "google.com",
  xai: "x.ai",
  deepseek: "deepseek.com",
  groq: "groq.com",
  mistral: "mistral.ai",
  meta: "meta.com",
  qwen: "qwen.ai",
  ollama: "ollama.com",
  openrouter: "openrouter.ai",
  literouter: "literouter.com",
  linkapi: "linkapi.ai",
};

const FAMILY_LABELS: Record<ModelFamily, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  xai: "xAI",
  deepseek: "DeepSeek",
  groq: "Groq",
  mistral: "Mistral",
  meta: "Meta",
  qwen: "Qwen",
  ollama: "Ollama",
  openrouter: "OpenRouter",
  literouter: "LiteRouter",
  linkapi: "LinkAPI",
  generic: "Model",
};

// Publishable keys are designed to ship in client code. The env var always
// wins; the fallback keeps logos working out-of-the-box for this deployment.
const TOKEN = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN || "pk_DMjYXh6LR8GusyUcqmSfmg";

export function logoUrlForFamily(family: ModelFamily, size = 96, dark = true): string | null {
  const domain = FAMILY_DOMAINS[family];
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

/** True when real logo.dev logos will render (token configured). */
export const hasLogoDevToken = TOKEN.length > 0;

export function BrandIcon({
  family,
  size = 18,
  className,
}: {
  family: ModelFamily;
  size?: number;
  className?: string;
}) {
  const theme = useStore((s) => s.theme);
  const [failed, setFailed] = useState(false);
  const url = logoUrlForFamily(family, 96, theme === "dark");

  if (url && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={`${FAMILY_LABELS[family]} logo`}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-[22%] object-contain", className)}
        style={{ width: size, height: size }}
      />
    );
  }

  // Neutral monogram fallback (no token configured, or logo missing)
  const label = FAMILY_LABELS[family];
  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[22%] border border-white/[0.08] bg-white/[0.06] font-semibold text-zinc-300 dark:border-white/[0.08]",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.52) }}
    >
      {label.charAt(0)}
    </span>
  );
}
