"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { all as allLanguages } from "lowlight";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowDown,
  Brain,
  Check,
  ChevronDown,
  Globe,
  Terminal,
  Wrench,
  Copy,
  Download,
  KeyRound,
  PanelRightOpen,
  Play,
  PackageX,
  PiggyBank,
  Pencil,
  RefreshCw,
  RotateCcw,
  TriangleAlert,
  Wallet,
  WifiOff,
  X,
  Clock,
  Gauge,
  FileWarning,
  Scissors,
  ServerOff,
  ShieldOff,
} from "lucide-react";
import type { ChatMessage, MediaPart, MessageError } from "@/lib/types";
import { useStore } from "@/store/useStore";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import { detectFamily } from "@/lib/models/detect";
import { cn, formatMs } from "@/lib/utils/cn";
import { RunnerFrame, RunnerOutput, useCodeRunner } from "./CodeRunner";
import {
  artifactKindFor,
  artifactTitle,
  isArtifactWorthy,
  isRunnableLang,
} from "@/lib/artifacts";
import { extractTextToolCalls, prettyToolArgs } from "@/lib/toolcalls";
import type { ToolCallRecord } from "@/lib/types";
import { formatTokenCount, formatUsd } from "@/lib/pricing";
import { getProviderDef, resolveProvider } from "@/lib/providers/registry";

// ─── Markdown ────────────────────────────────────────────────────────────────
function extractNodeText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join("");
  if (typeof node === "object" && "props" in (node as any)) {
    return extractNodeText((node as any).props?.children);
  }
  return "";
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const child = Array.isArray(children) ? children[0] : children;
  const cls =
    child && typeof child === "object" && "props" in (child as any)
      ? ((child as any).props.className ?? "")
      : "";
  const lang = /language-([\w-]+)/.exec(cls)?.[1];
  const codeText = extractNodeText(children);
  const runner = useCodeRunner();
  const setArtifact = useStore((s) => s.setArtifact);
  const runnable = isRunnableLang(lang);
  const artifactKind = artifactKindFor(lang);
  const artifactOk = isArtifactWorthy(lang, codeText);
  const codeBtnCls =
    "inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1 text-[11px] text-zinc-300 opacity-0 backdrop-blur transition hover:bg-white/[0.12] group-hover/code:opacity-100 disabled:cursor-wait [@media(hover:none)]:opacity-100";
  const copy = async () => {
    const text = ref.current?.querySelector("code")?.textContent ?? "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div ref={ref} className="group/code relative my-4 overflow-hidden rounded-[10px] border border-white/[0.08] bg-[#111113]">
      <div className="absolute right-2 top-2 z-10 flex items-center gap-1.5">
        {runnable && (
          <button
            onClick={() => runner.run(codeText)}
            disabled={runner.running}
            className={cn(codeBtnCls, runner.running && "opacity-100")}
            title="Run this JavaScript in a sandbox"
          >
            <Play size={12} /> Run
          </button>
        )}
        {artifactOk && artifactKind && (
          <button
            onClick={() =>
              setArtifact({
                title: artifactTitle(codeText, artifactKind),
                kind: artifactKind,
                language: lang ?? "",
                code: codeText,
              })
            }
            className={codeBtnCls}
            title="Open as artifact"
          >
            <PanelRightOpen size={12} /> Artifact
          </button>
        )}
        <button onClick={copy} className={codeBtnCls}>
          {copied ? <Check size={12} className="text-emerald-300" /> : <Copy size={12} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {lang && (
        <span className="absolute left-3 top-2.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
          {lang}
        </span>
      )}
      <div className="relative">
        <pre className="overflow-x-auto px-4 pb-3.5 pt-8 font-mono text-[13px] leading-6 text-zinc-200 [&>code]:bg-transparent">{children}</pre>
        <div className="code-fade" aria-hidden="true" />
      </div>
      <RunnerOutput lines={runner.lines} running={runner.running} onClear={runner.clear} />
      <RunnerFrame srcDoc={runner.srcDoc} />
    </div>
  );
}

export function MarkdownContent({ content, streaming }: { content: string; streaming?: boolean }) {
  return (
    <div className={cn("md-body", streaming && "streaming-caret")}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeRaw, rehypeSanitize, rehypeKatex, [rehypeHighlight, { languages: allLanguages, detect: true }]]}
        components={{
          pre: ({ children }: any) => <CodeBlock>{children}</CodeBlock>,
          code: ({ children, ...props }: any) => {
            const isBlock = String(children).includes("\n");
            return isBlock ? (
              <code {...props}>{children}</code>
            ) : (
              <code {...props}>{children}</code>
            );
          },
          table: ({ children }: any) => (
            <div className="my-4 overflow-x-auto rounded-[10px] border border-white/[0.08]">
              <table className="w-full border-collapse text-sm">{children}</table>
            </div>
          ),
          img: ({ src, alt }: any) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={alt ?? ""}
              title="Open full size"
              onClick={() => typeof src === "string" && window.open(src, "_blank", "noopener")}
              className="my-3 max-w-full cursor-zoom-in rounded-[10px] border border-white/[0.08]"
            />
          ),
          a: ({ children, href }: any) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

// ─── Thinking accordion ──────────────────────────────────────────────────────
function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function ThinkingBlock({ message, isStreaming }: { message: ChatMessage; isStreaming: boolean }) {
  const collapseWhenDone = useStore((s) => s.collapseThinkingWhenDone);
  const [manual, setManual] = useState<boolean | null>(null);
  const reasoning = message.reasoning ?? "";
  const contentStarted = message.content.length > 0;
  const activelyThinking = isStreaming && !contentStarted && reasoning.length > 0;
  const now = useNow(activelyThinking);

  if (!reasoning && !activelyThinking) return null;

  const open = manual ?? !(contentStarted && collapseWhenDone);
  const elapsed = activelyThinking && message.thinkingStartedAt
    ? now - message.thinkingStartedAt
    : message.thinkingMs;

  return (
    <div className="glass-inset mb-3 overflow-hidden rounded-[14px]">
      <button
        onClick={() => setManual(!open)}
        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-zinc-300 transition hover:bg-white/[0.03]"
      >
        <span className="relative flex">
          <Brain size={16} className={cn("text-zinc-200", activelyThinking && "animate-pulseGlow")} />
          {activelyThinking && (
            <span className="absolute inset-0 animate-ping rounded-full bg-white/25" />
          )}
        </span>
        <span className="font-medium">
          {activelyThinking
            ? `Thinking for ${formatMs(elapsed)}…`
            : `Thought process${elapsed !== undefined ? ` · ${formatMs(elapsed)}` : ""}`}
        </span>
        <ChevronDown
          size={15}
          className={cn("ml-auto text-zinc-500 transition-transform", open && "rotate-180")}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
          >
            <div className="max-h-80 overflow-y-auto border-t border-white/[0.06] px-4 py-3">
              <p className="whitespace-pre-wrap text-[13px] leading-6 text-zinc-400">{reasoning}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Structured error callout ────────────────────────────────────────────────
const ERROR_ICONS: Record<MessageError["kind"], ReactNode> = {
  auth: <KeyRound size={18} />,
  rate_limit: <Gauge size={18} />,
  insufficient_balance: <Wallet size={18} />,
  model_gone: <PackageX size={18} />,
  context_length: <Scissors size={18} />,
  content_filter: <ShieldOff size={18} />,
  overloaded: <Clock size={18} />,
  timeout: <Clock size={18} />,
  bad_request: <FileWarning size={18} />,
  network: <WifiOff size={18} />,
  not_found: <FileWarning size={18} />,
  server: <ServerOff size={18} />,
  aborted: <TriangleAlert size={18} />,
  budget: <PiggyBank size={18} />,
  unknown: <TriangleAlert size={18} />,
};

const ERROR_ACCENTS: Record<MessageError["kind"], string> = {
  auth: "border-red-400/25 text-red-300",
  rate_limit: "border-amber-400/25 text-amber-300",
  insufficient_balance: "border-red-400/25 text-red-300",
  model_gone: "border-amber-400/25 text-amber-300",
  context_length: "border-amber-400/25 text-amber-300",
  content_filter: "border-white/20 text-zinc-200",
  overloaded: "border-amber-400/25 text-amber-300",
  timeout: "border-amber-400/25 text-amber-300",
  bad_request: "border-amber-400/25 text-amber-300",
  network: "border-white/[0.14] text-zinc-300",
  not_found: "border-amber-400/25 text-amber-300",
  server: "border-red-400/25 text-red-300",
  aborted: "border-white/15 text-zinc-300",
  budget: "border-amber-400/25 text-amber-300",
  unknown: "border-red-400/25 text-red-300",
};

function ErrorCallout({ message }: { message: ChatMessage }) {
  const err = message.error!;
  const [showRaw, setShowRaw] = useState(false);
  const [retryIn, setRetryIn] = useState<number | undefined>(err.retryAfterSeconds);
  useEffect(() => {
    if (retryIn === undefined || retryIn <= 0) return;
    const id = setTimeout(
      () => setRetryIn((v) => (v !== undefined && v > 0 ? v - 1 : v)),
      1000,
    );
    return () => clearTimeout(id);
  }, [retryIn]);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const retryMessage = useStore((s) => s.retryMessage);
  const setProxy = useStore((s) => s.setProxy);
  const setModelPickerOpen = useStore((s) => s.setModelPickerOpen);
  const providerId = err.providerId;
  const [copiedErr, setCopiedErr] = useState(false);
  const providerDef = providerId ? getProviderDef(providerId) : undefined;
  const billingUrl = providerDef?.keyHelpUrl ?? providerDef?.docsUrl;

  const copyDetails = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          { title: err.title, kind: err.kind, status: err.status, code: err.code, providerId: err.providerId, modelId: err.modelId, message: err.message, upstream: err.raw ?? null },
          null,
          2,
        ),
      );
      setCopiedErr(true);
      setTimeout(() => setCopiedErr(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const enableProxyAndRetry = async () => {
    if (providerId) setProxy(providerId, true);
    await retryMessage(message.id);
  };

  return (
    <div className={cn("rounded-[14px] border bg-red-500/[0.05] p-4 backdrop-blur-xl", ERROR_ACCENTS[err.kind])}>
      <div className="flex items-start gap-3">
        <div className="mt-0.5 shrink-0">{ERROR_ICONS[err.kind]}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-zinc-100">{err.title}</p>
            {err.status && (
              <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                HTTP {err.status}
                {err.code ? ` · ${err.code}` : ""}
              </span>
            )}
          </div>
          <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-6 text-zinc-300">{err.message}</p>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => void retryMessage(message.id)}
              disabled={retryIn !== undefined && retryIn > 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-white/[0.14] disabled:cursor-wait disabled:opacity-50"
            >
              <RotateCcw size={13} /> {retryIn !== undefined && retryIn > 0 ? `Retry in ${retryIn}s` : "Retry"}
            </button>
            {err.kind === "model_gone" && (
              <button
                onClick={() => setModelPickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-white/20"
              >
                <PackageX size={13} /> Browse models
              </button>
            )}
            {err.kind === "insufficient_balance" && billingUrl && (
              <a
                href={billingUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300/25 bg-red-400/10 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:bg-red-400/20"
              >
                <Wallet size={13} /> Open provider billing/keys
              </a>
            )}
            {(err.kind === "auth" ||
              err.kind === "rate_limit" ||
              err.kind === "not_found" ||
              err.kind === "insufficient_balance" ||
              err.kind === "model_gone") && (
              <button
                onClick={() => setSettingsOpen(true, "providers")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300/30 bg-red-400/10 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:bg-red-400/20"
              >
                <KeyRound size={13} /> Open API key settings
              </button>
            )}
            {err.looksLikeCors && providerId && (
              <button
                onClick={() => void enableProxyAndRetry()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-white/20"
              >
                <WifiOff size={13} /> Enable CORS proxy &amp; retry
              </button>
            )}
            <button
              onClick={() => void copyDetails()}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-200"
            >
              {copiedErr ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
              {copiedErr ? "Copied" : "Copy details"}
            </button>
            <button
              onClick={() => setShowRaw((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-200"
            >
              <ChevronDown size={13} className={cn("transition-transform", showRaw && "rotate-180")} />
              Raw error details
            </button>
          </div>

          <AnimatePresence initial={false}>
            {showRaw && (
              <motion.pre
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="mt-3 overflow-x-auto rounded-[10px] border border-white/[0.08] bg-black/50 p-3 font-mono text-[11px] leading-5 text-zinc-400"
              >
                {JSON.stringify(
                  {
                    title: err.title,
                    status: err.status,
                    code: err.code,
                    kind: err.kind,
                    providerId: err.providerId,
                    modelId: err.modelId,
                    retryAfterSeconds: err.retryAfterSeconds,
                    upstream: err.raw ?? null,
                  },
                  null,
                  2,
                )}
              </motion.pre>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

// ─── Generated media (images / video / audio) ───────────────────────────────
function MediaGallery({ media }: { media: MediaPart[] }) {
  const [lightbox, setLightbox] = useState<string | null>(null);
  const images = media.filter((m) => m.kind === "image");
  const videos = media.filter((m) => m.kind === "video");
  const audios = media.filter((m) => m.kind === "audio");
  const srcOf = (m: MediaPart) => m.dataUrl ?? m.url ?? "";

  return (
    <div className="mt-3 flex flex-col gap-3">
      {images.length > 0 && (
        <div className={cn("grid gap-2", images.length > 1 ? "grid-cols-2" : "max-w-md grid-cols-1")}>
          {images.map((m, i) => (
            <div key={`img-${i}`} className="group/media relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={srcOf(m)}
                alt="Generated image"
                title="Click to enlarge"
                onClick={() => setLightbox(srcOf(m))}
                className="w-full cursor-zoom-in rounded-[10px] border border-white/[0.08] object-cover transition hover:brightness-105"
              />
              <a
                href={srcOf(m)}
                download="tuffbyok-image.png"
                onClick={(e) => e.stopPropagation()}
                title="Download image"
                className="absolute bottom-2 right-2 rounded-[8px] bg-black/65 p-1.5 text-white opacity-0 backdrop-blur transition hover:bg-black/85 group-hover/media:opacity-100"
              >
                <Download size={14} />
              </a>
            </div>
          ))}
        </div>
      )}
      {videos.map((m, i) => (
        <video
          key={`vid-${i}`}
          controls
          playsInline
          preload="metadata"
          src={srcOf(m)}
          className="w-full max-w-lg rounded-[10px] border border-white/[0.08] bg-black"
        />
      ))}
      {audios.map((m, i) => (
        <audio key={`aud-${i}`} controls preload="metadata" src={srcOf(m)} className="w-full max-w-md" />
      ))}

      <AnimatePresence>
        {lightbox && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            onClick={() => setLightbox(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox}
              alt="Generated image, enlarged"
              className="max-h-[90vh] max-w-full rounded-[14px] border border-white/10 object-contain"
            />
            <button
              className="absolute right-4 top-4 rounded-[8px] border border-white/15 bg-white/[0.06] p-2 text-zinc-200 backdrop-blur transition hover:bg-white/[0.12]"
              aria-label="Close"
            >
              <X size={17} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Single message ──────────────────────────────────────────────────────────
function SmallAction({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-100"
    >
      {children}
    </button>
  );
}

function ToolCallChip({ tc }: { tc: ToolCallRecord }) {
  const [open, setOpen] = useState(false);
  const lower = tc.name.toLowerCase();
  const Icon = /code|python|bash|shell|exec|terminal|computer/.test(lower)
    ? Terminal
    : /search|browse|web|fetch|http/.test(lower)
      ? Globe
      : Wrench;
  const pretty = prettyToolArgs(tc.args);
  const preview = pretty
    ? pretty.split("\n").join(" ").trim()
    : tc.result
      ? tc.result.split("\n").join(" ").trim().slice(0, 90)
      : "";
  const hasDetails = !!pretty || !!tc.result;
  return (
    <div className="rounded-[10px] border border-white/[0.08] bg-white/[0.03]">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left"
        aria-expanded={open}
      >
        <Icon size={13} className="shrink-0 text-zinc-400" />
        <span className="shrink-0 font-mono text-[12px] font-medium text-zinc-200">
          {tc.name}
        </span>
        {tc.kind === "server" && (
          <span className="shrink-0 rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">
            built-in
          </span>
        )}
        {preview && (
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-zinc-500">
            {preview}
          </span>
        )}
        {hasDetails && (
          <ChevronDown
            size={13}
            className={cn(
              "shrink-0 text-zinc-500 transition-transform",
              !preview && "ml-auto",
              open && "rotate-180",
            )}
          />
        )}
      </button>
      {open && hasDetails && (
        <div className="border-t border-white/[0.06] px-2.5 py-2">
          {pretty && (
            <>
              <p className="mb-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Arguments
              </p>
              <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-zinc-300">
                {pretty}
              </pre>
            </>
          )}
          {tc.result && (
            <>
              <p className="mb-1 mt-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Result
              </p>
              <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-zinc-300">
                {tc.result.slice(0, 3000)}
              </pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MessageBubble({ message, isLast }: { message: ChatMessage; isLast: boolean }) {
  const streamingId = useStore((s) => s.streamingMessageId);
  const regenerate = useStore((s) => s.regenerate);
  const editAndBranch = useStore((s) => s.editAndBranch);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const isStreaming = streamingId === message.id;
  const extracted = useMemo(() => extractTextToolCalls(message.content), [message.content]);
  const visibleToolCalls = [...(message.toolCalls ?? []), ...extracted.calls];

  const isUser = message.role === "user";
  const family = message.modelId ? detectFamily(message.modelId) : "generic";
  const resolvedProvider = message.providerId
    ? resolveProvider(message.providerId, useStore.getState())
    : null;
  const isRouterProvider = !!resolvedProvider?.isRouter;

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* noop */
    }
  };

  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="group flex justify-end gap-3"
      >
        <div className="max-w-[78%]">
          {message.attachments && message.attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap justify-end gap-2">
              {message.attachments.map((a) =>
                a.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={a.id}
                    src={a.dataUrl}
                    alt={a.name}
                    className="max-h-44 rounded-[10px] border border-white/10 object-cover"
                  />
                ) : (
                  <span
                    key={a.id}
                    className="glass-inset rounded-lg px-2.5 py-1.5 text-xs text-zinc-300"
                  >
                    {a.name}
                  </span>
                ),
              )}
            </div>
          )}
          {editing ? (
            <div className="glass-strong w-[420px] max-w-[80vw] rounded-[14px] p-3">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={4}
                className="w-full resize-none bg-transparent text-[15px] leading-6 outline-none"
                autoFocus
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  onClick={() => setEditing(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-zinc-400 hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setEditing(false);
                    void editAndBranch(message.id, draft);
                  }}
                  className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-white"
                >
                  Edit &amp; branch
                </button>
              </div>
            </div>
          ) : (
            <div className="glass rounded-[14px] rounded-br-lg px-4 py-3">
              <p className="whitespace-pre-wrap text-[15px] leading-7 text-zinc-100">{message.content}</p>
            </div>
          )}
          {!editing && (
            <div className="mt-1 flex justify-end opacity-0 transition group-hover:opacity-100">
              <SmallAction title="Edit & branch" onClick={() => { setDraft(message.content); setEditing(true); }}>
                <Pencil size={13} /> Edit &amp; branch
              </SmallAction>
              <SmallAction title="Copy" onClick={() => void copyContent()}>
                {copied ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy"}
              </SmallAction>
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  // Assistant
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="group flex gap-3.5"
    >
      <div className="glass-inset flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]">
        <BrandIcon
          family={family}
          size={19}
          modelId={message.modelId}
          providerId={message.providerId}
          providerBaseUrl={resolvedProvider?.baseUrl}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-zinc-200">
            {message.modelId ?? "Assistant"}
          </span>
          {isRouterProvider && resolvedProvider && !message.error && (
            <span className="text-[11px] text-zinc-600">via {resolvedProvider.name}</span>
          )}
          {message.error && (
            <button
              onClick={() => setSettingsOpen(true, "providers")}
              className="text-[11px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline"
            >
              via {message.providerId}
            </button>
          )}
        </div>

        <ThinkingBlock message={message} isStreaming={isStreaming} />

        {!message.error && visibleToolCalls.length > 0 && (
          <div className="mb-2.5 flex flex-col gap-1.5">
            {visibleToolCalls.map((tc, i) => (
              <ToolCallChip key={tc.id ?? `${tc.name}-${i}`} tc={tc} />
            ))}
          </div>
        )}

        {message.error ? (
          <ErrorCallout message={message} />
        ) : message.content ? (
          <MarkdownContent
            content={extracted.calls.length ? extracted.text : message.content}
            streaming={isStreaming}
          />
        ) : isStreaming ? (
          <div className="flex items-center gap-2 py-2 text-sm text-zinc-500">
            <RefreshCw size={14} className="animate-spin" /> Waiting for response…
          </div>
        ) : null}

        {!message.error && message.media && message.media.length > 0 && (
          <MediaGallery media={message.media} />
        )}

        {isStreaming && (
          <div className="mt-2 text-[11px] text-zinc-600">
            Streaming · ~
            {formatTokenCount(
              Math.ceil(
                ((message.content?.length ?? 0) + (message.reasoning?.length ?? 0)) / 4,
              ),
            )}{" "}
            tok
          </div>
        )}

        {!isStreaming && !message.error && (message.content || message.media?.length) && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {message.content && (
              <>
            <SmallAction title="Copy response" onClick={() => void copyContent()}>
              {copied ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
            </SmallAction>
            {isLast && (
              <SmallAction title="Regenerate" onClick={() => void regenerate()}>
                <RotateCcw size={13} /> Regenerate
              </SmallAction>
            )}
            <SmallAction
              title="Edit & branch"
              onClick={() => {
                const next = window.prompt("Edit this response and branch a new thread:", message.content);
                if (next !== null && next !== message.content) void editAndBranch(message.id, next);
              }}
            >
              <Pencil size={13} /> Edit &amp; branch
            </SmallAction>
              </>
            )}
            <span className="ml-2 text-[11px] text-zinc-600">
              {[
                message.latencyMs !== undefined
                  ? `responded in ${formatMs(message.latencyMs)}`
                  : null,
                message.latencyMs !== undefined &&
                message.latencyMs > 0 &&
                message.tokens?.completion !== undefined
                  ? `${Math.max(1, Math.round(message.tokens.completion / (message.latencyMs / 1000)))} tok/s`
                  : null,
                message.costUsd !== undefined
                  ? message.costUsd === 0
                    ? "$0 · free"
                    : `≈ ${formatUsd(message.costUsd)}${message.usageEstimated ? " (est. tok)" : ""}`
                  : null,
                message.tokens?.completion !== undefined
                  ? `${formatTokenCount(message.tokens.completion)} tok out`
                  : null,
                message.tokens?.prompt !== undefined
                  ? `${formatTokenCount(message.tokens.prompt)} tok in`
                  : null,
                message.thinkingMs !== undefined ? `thought ${formatMs(message.thinkingMs)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ─── Stream ──────────────────────────────────────────────────────────────────
export function MessageList() {
  const messages = useStore((s) => s.messages);
  const activeThreadId = useStore((s) => s.activeThreadId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastLen = messages[messages.length - 1]?.content.length ?? 0;
  const lastReasoningLen = messages[messages.length - 1]?.reasoning?.length ?? 0;

  // Jump to bottom when switching threads
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeThreadId]);

  // While streaming: follow only if the reader is already near the bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distance < 200) el.scrollTop = el.scrollHeight;
  }, [messages.length, lastLen, lastReasoningLen]);

  const streamingId = useStore((s) => s.streamingMessageId);
  const [showJump, setShowJump] = useState(false);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJump(distance > 420);
  };
  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setShowJump(false);
  };

  const threadCostUsd = messages.reduce((n, m) => n + (m.costUsd ?? 0), 0);
  const threadTokOut = messages.reduce((n, m) => n + (m.tokens?.completion ?? 0), 0);
  const hasUsage = messages.some((m) => m.costUsd !== undefined || m.tokens !== undefined);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} onScroll={onScroll} className="absolute inset-0 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 pb-10 pt-6 sm:px-6">
          {messages.map((m, i) => (
            <MessageBubble key={m.id} message={m} isLast={i === messages.length - 1} />
          ))}
          {hasUsage && (
            <div className="pb-2 text-center text-[11px] text-zinc-600">
              This chat · {threadCostUsd > 0 ? `≈ ${formatUsd(threadCostUsd)}` : "$0"} ·{" "}
              {formatTokenCount(threadTokOut)} tok out
            </div>
          )}
        </div>
      </div>
      <AnimatePresence>
        {showJump && (
          <motion.button
            initial={{ opacity: 0, y: 8, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 8, x: "-50%" }}
            transition={{ duration: 0.16 }}
            onClick={jumpToLatest}
            className="absolute bottom-6 left-1/2 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-zinc-900/90 px-3 py-1.5 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur transition hover:border-white/20"
            title="Jump to latest message"
          >
            {streamingId && (
              <span className="h-1.5 w-1.5 animate-pulseGlow rounded-full bg-zinc-100" />
            )}
            <ArrowDown size={14} />
            Latest
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
