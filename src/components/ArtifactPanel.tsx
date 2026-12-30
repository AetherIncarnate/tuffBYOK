"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Atom, Braces, Check, Copy, Download, Globe, RotateCcw, X } from "lucide-react";
import { useStore } from "@/store/useStore";
import { MarkdownContent } from "./MessageList";
import { RunnerFrame, RunnerOutput, useCodeRunner } from "./CodeRunner";
import { buildReactPreviewSrcdoc } from "@/lib/runner";
import type { ArtifactKind } from "@/lib/artifacts";
import { cn } from "@/lib/utils/cn";

const KIND_ICON: Record<ArtifactKind, typeof Globe> = {
  html: Globe,
  react: Atom,
  js: Braces,
};

const KIND_LABEL: Record<ArtifactKind, string> = {
  html: "HTML",
  react: "React",
  js: "JavaScript",
};

function PanelIconButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100"
    >
      {children}
    </button>
  );
}

/**
 * Artifact side panel (Claude-style). Desktop: a right-hand column that
 * shrinks the chat; mobile: a full-screen overlay. HTML artifacts preview
 * in a sandboxed iframe, React artifacts are transpiled (Babel) and
 * rendered in a sandbox, JS artifacts run with captured console output.
 */
export function ArtifactPanel() {
  const artifact = useStore((s) => s.artifact);
  const setArtifact = useStore((s) => s.setArtifact);
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [copied, setCopied] = useState(false);
  const { lines, running, run, clear, srcDoc } = useCodeRunner();

  useEffect(() => {
    setTab("preview");
    setCopied(false);
  }, [artifact]);

  useEffect(() => {
    if (artifact?.kind === "js" && tab === "preview") run(artifact.code);
  }, [artifact, tab, run]);

  useEffect(() => {
    if (!artifact) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setArtifact(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [artifact, setArtifact]);

  const codeFence = useMemo(
    () => (artifact ? "```" + artifact.language + "\n" + artifact.code + "\n```" : ""),
    [artifact],
  );
  const reactSrcDoc = useMemo(
    () => (artifact?.kind === "react" ? buildReactPreviewSrcdoc(artifact.code) : ""),
    [artifact],
  );

  if (!artifact) return null;

  const Icon = KIND_ICON[artifact.kind];
  const close = () => {
    clear();
    setArtifact(null);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };
  const download = () => {
    const ext =
      artifact.kind === "html"
        ? "html"
        : artifact.kind === "react"
          ? artifact.language.toLowerCase() === "tsx"
            ? "tsx"
            : "jsx"
          : "js";
    const slug =
      artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") ||
      "artifact";
    const url = URL.createObjectURL(
      new Blob([artifact.code], {
        type: artifact.kind === "html" ? "text/html" : "text/javascript",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.${ext}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <AnimatePresence>
      <motion.aside
        key="artifact-panel"
        initial={{ opacity: 0, x: 32 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 32 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="fixed inset-0 z-50 flex flex-col bg-[#101012] md:relative md:z-auto md:w-[470px] md:shrink-0 md:border-l md:border-white/[0.08]"
      >
        <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2.5">
          <Icon size={15} className="shrink-0 text-zinc-400" />
          <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-zinc-100">
            {artifact.title}
          </p>
          <PanelIconButton onClick={() => void copy()} title="Copy code">
            {copied ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}
          </PanelIconButton>
          <PanelIconButton onClick={download} title="Download file">
            <Download size={14} />
          </PanelIconButton>
          <PanelIconButton onClick={close} title="Close artifact (Esc)">
            <X size={15} />
          </PanelIconButton>
        </div>

        <div className="flex items-center gap-1 border-b border-white/[0.06] px-3 py-2">
          {(
            [
              ["preview", "Preview"],
              ["code", "Code"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs transition",
                tab === id
                  ? "bg-white/[0.09] text-zinc-100"
                  : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-300",
              )}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            {KIND_LABEL[artifact.kind]}
          </span>
          {artifact.kind === "js" && tab === "preview" && (
            <PanelIconButton onClick={() => run(artifact.code)} title="Run again">
              <RotateCcw size={13} />
            </PanelIconButton>
          )}
        </div>

        {tab === "preview" ? (
          <div className="relative flex min-h-0 flex-1 flex-col">
            {artifact.kind === "html" && (
              <iframe
                key={artifact.code}
                title="Artifact preview"
                sandbox="allow-scripts"
                srcDoc={artifact.code}
                className="min-h-0 flex-1 border-0"
              />
            )}
            {artifact.kind === "react" && (
              <iframe
                key={artifact.code}
                title="Artifact preview"
                sandbox="allow-scripts"
                srcDoc={reactSrcDoc}
                className="min-h-0 flex-1 border-0"
              />
            )}
            {artifact.kind === "js" && (
              <>
                <RunnerFrame srcDoc={srcDoc} />
                <RunnerOutput lines={lines} running={running} onClear={clear} grow />
              </>
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <MarkdownContent content={codeFence} />
          </div>
        )}
      </motion.aside>
    </AnimatePresence>
  );
}
