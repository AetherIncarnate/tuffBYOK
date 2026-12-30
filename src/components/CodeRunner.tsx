"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { buildRunnerSrcdoc, nextRunId, type RunLine } from "@/lib/runner";
import { cn } from "@/lib/utils/cn";

const RUN_TIMEOUT_MS = 8000;

/**
 * Runs JavaScript in a hidden sandboxed iframe and collects console output.
 * The iframe only exists while a run is in flight (or briefly after, to
 * flush trailing messages) and is removed on completion/timeout/unmount.
 */
export function useCodeRunner() {
  const [lines, setLines] = useState<RunLine[]>([]);
  const [running, setRunning] = useState(false);
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  const idRef = useRef("");
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const run = useCallback(
    (code: string) => {
      const id = nextRunId();
      idRef.current = id;
      setLines([]);
      setRunning(true);
      setSrcDoc(buildRunnerSrcdoc(code, id));
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        setLines((prev) =>
          prev.some((l) => l.kind === "error" && l.text.startsWith("Stopped"))
            ? prev
            : [...prev, { kind: "error", text: "Stopped — code ran longer than 8 seconds." }],
        );
        setRunning(false);
        setSrcDoc(null);
      }, RUN_TIMEOUT_MS);
    },
    [clearTimer],
  );

  const clear = useCallback(() => {
    idRef.current = "";
    setLines([]);
    setRunning(false);
    setSrcDoc(null);
    clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { tuffRun?: number; id?: string; kind?: string; text?: unknown } | null;
      if (!d || d.tuffRun !== 1 || d.id !== idRef.current) return;
      if (d.kind === "done") {
        setRunning(false);
        clearTimer();
        // Keep the frame briefly so any trailing messages flush first.
        window.setTimeout(() => {
          setSrcDoc((cur) => (idRef.current === d.id ? null : cur));
        }, 350);
        return;
      }
      const kind = (["log", "info", "warn", "error"] as const).includes(d.kind as never)
        ? (d.kind as RunLine["kind"])
        : "log";
      setLines((prev) => [...prev.slice(-199), { kind, text: String(d.text ?? "") }]);
    };
    window.addEventListener("message", onMsg);
    return () => {
      window.removeEventListener("message", onMsg);
      clearTimer();
    };
  }, [clearTimer]);

  return { lines, running, run, clear, srcDoc };
}

/** The hidden sandbox frame. Mount only the current run's srcDoc. */
export function RunnerFrame({ srcDoc }: { srcDoc: string | null }) {
  if (!srcDoc) return null;
  return (
    <iframe
      title="Code sandbox"
      aria-hidden="true"
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      className="pointer-events-none absolute h-px w-px opacity-0"
      tabIndex={-1}
    />
  );
}

export function RunnerOutput({
  lines,
  running,
  onClear,
  grow = false,
}: {
  lines: RunLine[];
  running: boolean;
  onClear: () => void;
  /** Fill the available height (artifact panel) instead of capping at 11rem. */
  grow?: boolean;
}) {
  if (lines.length === 0 && !running) return null;
  return (
    <div
      className={cn(
        "border-t border-white/[0.08] bg-black/30",
        grow && "flex min-h-0 flex-1 flex-col",
      )}
    >
      <div className="flex shrink-0 items-center gap-2 px-3 pt-2">
        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
          Output
        </span>
        {running && <span className="h-1.5 w-1.5 animate-pulseGlow rounded-full bg-zinc-100" />}
        {lines.length > 0 && (
          <button
            onClick={onClear}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <X size={11} /> Clear
          </button>
        )}
      </div>
      <div
        className={cn(
          "overflow-y-auto px-3 pb-2.5 pt-1.5 font-mono text-[12px] leading-relaxed",
          grow ? "min-h-0 flex-1" : "max-h-44",
        )}
      >
        {lines.map((l, i) => (
          <p
            key={i}
            className={cn(
              "whitespace-pre-wrap break-words",
              l.kind === "error"
                ? "text-red-300"
                : l.kind === "warn"
                  ? "text-amber-300"
                  : "text-zinc-300",
            )}
          >
            {l.text || " "}
          </p>
        ))}
        {running && lines.length === 0 && <p className="text-zinc-500">Running…</p>}
      </div>
    </div>
  );
}
