"use client";

import type { ModelFamily } from "../models/detect";
import { cn } from "../utils/cn";

/**
 * Crisp, recognizable brand marks drawn as inline SVG (keeps the bundle
 * light vs. a full icon font). Keyed by model *family* so routed models
 * (e.g. `anthropic/claude-3.7-sonnet` on OpenRouter) show the Claude mark,
 * with a separate router badge rendered by <RouterBadge/>.
 */
const PATHS: Record<ModelFamily, React.ReactNode> = {
  openai: (
    <g fill="currentColor">
      <path d="M12 2.2c.6 0 1.2.2 1.6.6l5.2 3c.9.5 1.4 1.5 1.4 2.5v7.4c0 1-.5 2-1.4 2.5l-5.2 3c-.9.5-1.9.5-2.8 0l-5.2-3c-.9-.5-1.4-1.5-1.4-2.5V8.3c0-1 .5-2 1.4-2.5l5.2-3c.4-.4.7-.6 1.2-.6Zm0 1.9c-.3 0-.6.1-.9.3l-4.9 2.8c-.6.3-1 .9-1 1.6v6.4c0 .7.4 1.3 1 1.6l4.9 2.8c.6.3 1.2.3 1.8 0l4.9-2.8c.6-.3 1-.9 1-1.6V8.8c0-.7-.4-1.3-1-1.6L12.9 4.4c-.3-.2-.6-.3-.9-.3Z" opacity=".95" />
      <path d="M12 7.1l3.4 2v5.8l-3.4 2-3.4-2V9.1l3.4-2Zm0 1.9-1.7 1v3l1.7 1 1.7-1v-3l-1.7-1Z" />
    </g>
  ),
  anthropic: (
    <g stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
      <path d="M12 3v18" />
      <path d="M4.2 7.5l15.6 9" />
      <path d="M19.8 7.5l-15.6 9" />
    </g>
  ),
  google: (
    <path
      fill="currentColor"
      d="M12 2c.7 4.8 2.2 8.4 4.6 10.2C19 14 22 15 22 15s-3 1-5.4 2.8C14.2 19.6 12.7 22.4 12 22c-.7.4-2.2-2.4-4.6-4.2C5 16 2 15 2 15s3-1 5.4-2.8C9.8 10.4 11.3 6.8 12 2Z"
      transform="scale(.92) translate(1 1)"
    />
  ),
  xai: (
    <path
      fill="currentColor"
      d="M4 3h3.4l4 5.6L16 3h3.6l-6.2 8.2L20 21h-3.4l-4.4-6.2L6.8 21H3.2l6.6-8.7L4 3Zm2.6 1.6 5.6 7.9-5 6.9h2.3l4-5.6 4 5.6h2.9l-5.6-7.9 5-6.9h-2.3l-4 5.6-4-5.6H6.6Z"
    />
  ),
  deepseek: (
    <g fill="currentColor">
      <path d="M12 3.2c3.2 0 5.9 2.1 6.9 5-.7-.5-1.5-.8-2.4-.8-3 0-5.4 2.3-5.6 5.2-.1 1.9 1.2 3.3 2.8 3.3 1.4 0 2.6-1.1 2.6-2.5 0-1.2-.9-2.2-2-2.3.3-1.2 1.3-2 2.5-2 .6 0 1.2.2 1.7.5-.5 2.6-2.6 4.6-5.3 4.9 1 .7 2.2 1 3.5 1 2.6 0 4.8-1.5 5.9-3.7.8 1.9.6 4.1-.7 5.8-1.6 2.2-4.4 3.4-7.2 3.4-3 0-5.7-1.4-7.4-3.6C5.7 15.6 4.8 13.9 4.8 12 4.8 7.1 8 3.2 12 3.2Z" transform="scale(.9) translate(1.3 .8)" />
    </g>
  ),
  groq: (
    <path
      fill="currentColor"
      d="M12 3.2A8.8 8.8 0 1 0 20.8 12H12v3.2h5.4c-.8 2.2-2.9 3.8-5.4 3.8a6.8 6.8 0 1 1 6.8-6.8h2.9A9 9 0 1 0 12 3.2Z"
    />
  ),
  mistral: (
    <g>
      <rect x="3" y="4" width="18" height="4" fill="#FF7000" />
      <rect x="3" y="10" width="10" height="4" fill="#FFD800" />
      <rect x="3" y="16" width="18" height="4" fill="#FF7000" />
      <rect x="15" y="10" width="6" height="4" fill="#222" opacity=".55" />
    </g>
  ),
  meta: (
    <path
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      d="M18.6 6.2c-1.8 0-3.2 1.5-4.4 3.4L12 13l-2.2-3.4C8.6 7.7 7.2 6.2 5.4 6.2c-2 0-3.4 1.6-3.4 3.6 0 2.3 1.7 4.4 3.9 6.5.9.9 1.9 1.7 2.5 1.7.9 0 1.6-.8 2.4-2l1.2-2 1.2 2c.8 1.2 1.5 2 2.4 2 .6 0 1.6-.8 2.5-1.7 2.2-2.1 3.9-4.2 3.9-6.5 0-2-1.4-3.6-3.4-3.6Z"
    />
  ),
  qwen: (
    <g fill="currentColor">
      <path d="M12 3a9 9 0 1 0 8.8 11.2l-2.9-.8A6.3 6.3 0 1 1 12 5.7c1.9 0 3.6 1 4.6 2.5l2.2-2.1A9 9 0 0 0 12 3Z" />
      <path d="M17.5 13.2l3.9 4.6a1.8 1.8 0 0 1-2.8 2.4L14 15.4l3.5-2.2Z" />
    </g>
  ),
  ollama: (
    <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M7 4.5C6 3.8 4.8 4.4 4.9 5.8l.3 3.4M17 4.5c1-.7 2.2-.1 2.1 1.3l-.3 3.4" />
      <path d="M6.2 9.2c0-2 2.6-3.6 5.8-3.6s5.8 1.6 5.8 3.6v6.1c0 2.6-2.6 4.7-5.8 4.7s-5.8-2.1-5.8-4.7V9.2Z" />
      <path d="M9.4 13.2h.01M14.6 13.2h.01" strokeWidth="2.6" />
      <path d="M10.2 16.6c.6.5 1.2.7 1.8.7s1.2-.2 1.8-.7" />
    </g>
  ),
  openrouter: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8.5h11M11.5 4L16 8.5 11.5 13" />
      <path d="M20 15.5H9M12.5 11L8 15.5l4.5 4.5" />
    </g>
  ),
  generic: (
    <path
      fill="currentColor"
      d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 11 .9 2.6L23 17.5l-2.1.9L20 21l-.9-2.6L17 17.5l2.1-.9L20 14Z"
    />
  ),
};

const FAMILY_COLORS: Record<ModelFamily, string> = {
  openai: "text-emerald-300",
  anthropic: "text-[#E8A17A]",
  google: "text-sky-300",
  xai: "text-zinc-100",
  deepseek: "text-blue-300",
  groq: "text-orange-300",
  mistral: "text-amber-300",
  meta: "text-blue-300",
  qwen: "text-violet-300",
  ollama: "text-zinc-200",
  openrouter: "text-zinc-100",
  generic: "text-indigo-300",
};

export function BrandIcon({
  family,
  size = 18,
  className,
}: {
  family: ModelFamily;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={cn("shrink-0", FAMILY_COLORS[family], className)}
      aria-hidden="true"
    >
      {PATHS[family]}
    </svg>
  );
}

/** Small badge indicating the request is routed through an aggregator. */
export function RouterBadge({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-300",
        className,
      )}
      title={`Routed via ${label}`}
    >
      <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true">
        {PATHS.openrouter}
      </svg>
      {label}
    </span>
  );
}
