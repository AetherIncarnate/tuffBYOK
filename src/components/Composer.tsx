"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRightLeft, ArrowUp, Brain, Check, Dices, Globe, ImagePlus, KeyRound, Mic, PiggyBank, Plus, Square, X } from "lucide-react";
import { useStore } from "@/store/useStore";
import { storage } from "@/lib/storage/indexedDb";
import type { Attachment } from "@/lib/types";
import { uid } from "@/lib/types";
import { getProviderDef, modelsForProvider } from "@/lib/providers/registry";
import { estimateTokens, formatTokenCount, formatUsd, remoteContextFor } from "@/lib/pricing";
import { budgetStatus } from "@/lib/budget";
import { inferCapabilities, supportsWebSearch } from "@/lib/models/detect";
import { cn } from "@/lib/utils/cn";
import { hasKeyFor } from "./TopBar";

async function fileToAttachment(file: File): Promise<Attachment> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { id: uid(), name: file.name, mime: file.type, size: file.size, dataUrl };
}

export function Composer() {
  const send = useStore((s) => s.send);
  const stop = useStore((s) => s.stop);
  const streamingMessageId = useStore((s) => s.streamingMessageId);
  const personas = useStore((s) => s.personas);
  const activePersonaId = useStore((s) => s.activePersonaId);
  const setActivePersona = useStore((s) => s.setActivePersona);
  const thinkingEnabled = useStore((s) => s.thinkingEnabled);
  const webSearchEnabled = useStore((s) => s.webSearchEnabled);
  const setWebSearchEnabled = useStore((s) => s.setWebSearchEnabled);
  const setThinkingEnabled = useStore((s) => s.setThinkingEnabled);
  const activeProviderId = useStore((s) => s.activeProviderId);
  const activeModelId = useStore((s) => s.activeModelId);
  const apiKeys = useStore((s) => s.apiKeys);
  const secondaryApiKeys = useStore((s) => s.secondaryApiKeys);
  const customEndpoints = useStore((s) => s.customEndpoints);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const refreshThreads = useStore((s) => s.refreshThreads);
  const surpriseMe = useStore((s) => s.surpriseMe);
  const modelCache = useStore((s) => s.modelCache);
  const failoverNotice = useStore((s) => s.failoverNotice);
  const setFailoverNotice = useStore((s) => s.setFailoverNotice);
  const totalSpendUsd = useStore((s) => s.totalSpendUsd);
  const budgetWarnUsd = useStore((s) => s.budgetWarnUsd);
  const budgetHardUsd = useStore((s) => s.budgetHardUsd);
  const messages = useStore((s) => s.messages);

  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [micSupported, setMicSupported] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [budgetDismissedFor, setBudgetDismissedFor] = useState<number | null>(null);
  const budgetWarnActive =
    budgetStatus(totalSpendUsd, { warnUsd: budgetWarnUsd, hardUsd: budgetHardUsd }) === "warn";
  const recogRef = useRef<any>(null);

  useEffect(() => {
    const w = window as any;
    setMicSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => {
      try {
        recogRef.current?.stop();
      } catch {
        /* already stopped */
      }
    };
  }, []);

  const toggleMic = () => {
    if (listening) {
      try {
        recogRef.current?.stop();
      } catch {
        /* noop */
      }
      setListening(false);
      return;
    }
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      const t: string | undefined = e.results?.[0]?.[0]?.transcript;
      if (t) setText((prev) => (prev.trim() ? `${prev} ${t}` : t));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recogRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isStreaming = !!streamingMessageId;
  const keyReady = hasKeyFor(activeProviderId, { apiKeys, secondaryApiKeys, customEndpoints });
  const providerDef = getProviderDef(activeProviderId);
  const needsKey = providerDef?.requiresKey;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const wasStreaming = useRef(false);
  useEffect(() => {
    if (isStreaming) wasStreaming.current = true;
    else if (wasStreaming.current) {
      wasStreaming.current = false;
      textareaRef.current?.focus();
    }
  }, [isStreaming]);

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const images = Array.from(files).filter((f) => f.type.startsWith("image/"));
    const added = await Promise.all(images.map(fileToAttachment));
    setAttachments((prev) => [...prev, ...added]);
  };

  const applyPersona = async (personaId: string) => {
    setActivePersona(personaId);
    const state = useStore.getState();
    const persona = state.personas.find((p) => p.id === personaId);
    if (state.activeThreadId && persona) {
      const thread = state.threads.find((t) => t.id === state.activeThreadId);
      if (thread) {
        await storage.putThread({ ...thread, personaId, systemPrompt: persona.systemPrompt });
        await refreshThreads();
        void state.selectThread(thread.id);
      }
    }
  };

  const submit = () => {
    const content = text.trim();
    if (!content && attachments.length === 0) return;
    if (isStreaming) return;
    void send(content || "Describe this image.", attachments.length ? attachments : undefined);
    setText("");
    setAttachments([]);
    textareaRef.current?.focus();
  };

  const contextEstimate = useMemo(() => {
    let tokens = estimateTokens(text);
    for (const m of messages) {
      tokens += estimateTokens(m.content);
      if (m.reasoning) tokens += estimateTokens(m.reasoning);
    }
    const activeModel = modelsForProvider(activeProviderId, modelCache).find(
      (mm) => mm.id === activeModelId,
    );
    const limit =
      activeModel?.contextLength ?? remoteContextFor(activeModelId, activeProviderId);
    return { tokens, limit };
  }, [messages, text, activeProviderId, activeModelId, modelCache]);
  const contextPct = contextEstimate.limit
    ? Math.min(100, Math.round((contextEstimate.tokens / contextEstimate.limit) * 100))
    : null;

  const webSearchSupported = supportsWebSearch(activeProviderId, activeModelId);
  const modelInfo = inferCapabilities({ id: activeModelId });
  const visionWarning = attachments.length > 0 && !modelInfo.vision;
  const canSend = (!!text.trim() || attachments.length > 0) && !isStreaming;

  return (
    <div id="composer-bar" className="pointer-events-none sticky bottom-0 z-30 px-3 pb-3 pt-2 sm:px-4">
      <div className="pointer-events-auto mx-auto w-full max-w-3xl">
        <AnimatePresence>
          {attachments.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mb-2 flex flex-wrap items-center gap-2"
            >
              {attachments.map((a) => (
                <span key={a.id} className="group relative overflow-hidden rounded-[10px] border border-white/[0.08]">
                  {a.dataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.dataUrl} alt={a.name} className="h-12 w-12 object-cover" />
                  )}
                  <button
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                    className="absolute right-1 top-1 rounded-[6px] bg-black/65 p-0.5 text-white opacity-0 transition group-hover:opacity-100"
                    aria-label={`Remove ${a.name}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {visionWarning && (
                <span className="text-xs text-amber-300">
                  “{activeModelId}” may not support images — this could fail with HTTP 400.
                </span>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {failoverNotice && (
          <div className="mb-2 inline-flex max-w-full items-center gap-1.5 rounded-[8px] border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-200">
            <ArrowRightLeft size={12} className="shrink-0 text-zinc-400" />
            <span className="min-w-0">{failoverNotice}</span>
            <button
              onClick={() => setFailoverNotice(null)}
              className="shrink-0 rounded p-0.5 text-zinc-500 transition hover:text-zinc-100"
              aria-label="Dismiss"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {budgetWarnActive && budgetDismissedFor !== budgetWarnUsd && (
          <div className="mb-2 inline-flex max-w-full items-center gap-1.5 rounded-[8px] border border-amber-300/20 bg-amber-400/[0.08] px-2.5 py-1.5 text-xs text-amber-200">
            <PiggyBank size={13} className="shrink-0" />
            <span className="min-w-0">
              ≈ {formatUsd(totalSpendUsd)} spent — past your {formatUsd(budgetWarnUsd)} soft budget.
            </span>
            <button
              onClick={() => setSettingsOpen(true, "data")}
              className="shrink-0 underline underline-offset-2 transition hover:text-amber-100"
            >
              Manage
            </button>
            <button
              onClick={() => setBudgetDismissedFor(budgetWarnUsd)}
              className="shrink-0 rounded p-0.5 text-amber-300/70 transition hover:text-amber-100"
              aria-label="Dismiss budget warning"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {!keyReady && needsKey && (
          <button
            onClick={() => setSettingsOpen(true, "providers")}
            className="mb-2 inline-flex items-center gap-1.5 rounded-[8px] border border-amber-300/20 bg-amber-400/[0.08] px-2.5 py-1.5 text-xs text-amber-200 transition hover:bg-amber-400/[0.14]"
          >
            <KeyRound size={12} /> Add an API key for this provider to start chatting
          </button>
        )}

        {/* Compact composer: input + integrated toolbar */}
        <div className="glass-strong rounded-[14px] px-2.5 pb-2 pt-2 transition-colors focus-within:border-white/20">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              void onFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            onPaste={(e) => {
              const images = Array.from(e.clipboardData.files).filter((f) =>
                f.type.startsWith("image/"),
              );
              if (images.length > 0) {
                e.preventDefault();
                void (async () => {
                  const added = await Promise.all(images.map(fileToAttachment));
                  setAttachments((prev) => [...prev, ...added]);
                })();
              }
            }}
            rows={1}
            id="composer-input"
            placeholder="Message…"
            className="max-h-[160px] min-h-[40px] w-full resize-none bg-transparent px-1.5 pb-1 pt-1 text-[15px] leading-6 text-zinc-100 outline-none placeholder:text-zinc-500"
          />

          <div className="relative mt-1 flex items-center gap-1 border-t border-white/[0.06] pt-1">
            <div className="relative">
              <button
                onClick={() => setPlusOpen((v) => !v)}
                className="relative flex h-7 w-7 items-center justify-center rounded-[8px] text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100"
                title="Attach, personas, dictation and more"
                aria-label="More actions"
                aria-expanded={plusOpen}
              >
                <Plus size={16} />
                {listening && (
                  <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-red-400" />
                )}
              </button>
              {plusOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setPlusOpen(false)} />
                  <div className="glass-strong absolute bottom-full left-0 z-50 mb-2 w-60 rounded-[12px] p-1.5">
                    <button
                      onClick={() => {
                        setPlusOpen(false);
                        fileRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[13px] text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-50"
                    >
                      <ImagePlus size={15} className="shrink-0 text-zinc-500" /> Attach image
                    </button>
                    <button
                      onClick={() => {
                        setPlusOpen(false);
                        void surpriseMe();
                      }}
                      disabled={isStreaming}
                      className="flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[13px] text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-50 disabled:opacity-40"
                    >
                      <Dices size={15} className="shrink-0 text-zinc-500" /> Surprise me
                      <span className="ml-auto text-[11px] text-zinc-600">random free model</span>
                    </button>
                    {micSupported && (
                      <button
                        onClick={() => {
                          toggleMic();
                          setPlusOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[13px] text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-50"
                      >
                        <Mic size={15} className={cn("shrink-0", listening ? "text-red-300" : "text-zinc-500")} />
                        {listening ? "Stop dictation" : "Dictate message"}
                      </button>
                    )}
                    <div className="my-1 border-t border-white/[0.06]" />
                    <p className="px-2.5 pb-1 pt-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                      Persona
                    </p>
                    {personas.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setPlusOpen(false);
                          void applyPersona(p.id);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-50"
                      >
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        {p.id === activePersonaId && <Check size={13} className="shrink-0 text-zinc-200" />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <button
              onClick={() => setThinkingEnabled(!thinkingEnabled)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-xs leading-none transition",
                thinkingEnabled
                  ? "bg-white/[0.09] text-zinc-100"
                  : "text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-300",
              )}
              title="Request reasoning / extended thinking where supported"
            >
              <Brain size={13} /> Thinking
              <span className={cn("h-1 w-1 rounded-full", thinkingEnabled ? "bg-zinc-100" : "bg-zinc-600")} />
            </button>

            <button
              onClick={() => setWebSearchEnabled(!webSearchEnabled)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-xs leading-none transition",
                webSearchEnabled
                  ? "bg-white/[0.09] text-zinc-100"
                  : webSearchSupported
                    ? "text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-300"
                    : "text-zinc-600 hover:bg-white/[0.06] hover:text-zinc-400",
              )}
              title={
                webSearchSupported
                  ? webSearchEnabled
                    ? "Web search on — the model can search the live web. Click to turn off."
                    : "Web search — let the model search the live web (server-side)"
                  : "Web search isn't supported by this model/provider — enabling it will have no effect"
              }
              aria-pressed={webSearchEnabled}
            >
              <Globe size={13} /> <span className="hidden sm:inline">Web search</span>
              <span
                className={cn(
                  "h-1 w-1 rounded-full",
                  webSearchEnabled ? "bg-zinc-100" : "bg-zinc-600",
                )}
              />
            </button>

            <div className="ml-auto flex items-center gap-3">
              {contextEstimate.tokens > 0 && (
                <span
                  className="hidden items-center sm:inline-flex"
                  title={`Estimated context usage: ~${formatTokenCount(contextEstimate.tokens)} tokens in this chat${contextEstimate.limit ? ` of ${formatTokenCount(contextEstimate.limit)} (${contextPct ?? 0}%)` : ""}`}
                >
                  <span
                    className={cn(
                      "whitespace-nowrap text-[11px] leading-none tabular-nums",
                      contextPct !== null && contextPct >= 90
                        ? "text-red-300"
                        : contextPct !== null && contextPct >= 75
                          ? "text-amber-300"
                          : "text-zinc-500",
                    )}
                  >
                    {formatTokenCount(contextEstimate.tokens)}
                    {contextEstimate.limit ? ` / ${formatTokenCount(contextEstimate.limit)}` : ""}
                  </span>
                </span>
              )}
            </div>

            {isStreaming ? (
              <button
                onClick={stop}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-red-400/[0.12] text-red-200 transition hover:bg-red-400/[0.2]"
                title="Stop generating"
              >
                <Square size={13} fill="currentColor" />
              </button>
            ) : (
              <button
                onClick={submit}
                disabled={!canSend}
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition",
                  canSend
                    ? "bg-zinc-100 text-zinc-900 hover:bg-white"
                    : "bg-white/[0.05] text-zinc-600",
                )}
                title="Send"
              >
                <ArrowUp size={16} strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
