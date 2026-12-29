"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Brain, ImagePlus, KeyRound, Send, Square, X } from "lucide-react";
import { useStore } from "@/store/useStore";
import { storage } from "@/lib/storage/indexedDb";
import type { Attachment } from "@/lib/types";
import { uid } from "@/lib/types";
import { getProviderDef } from "@/lib/providers/registry";
import { detectFamily, inferCapabilities } from "@/lib/models/detect";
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
  const setThinkingEnabled = useStore((s) => s.setThinkingEnabled);
  const activeProviderId = useStore((s) => s.activeProviderId);
  const activeModelId = useStore((s) => s.activeModelId);
  const apiKeys = useStore((s) => s.apiKeys);
  const customEndpoints = useStore((s) => s.customEndpoints);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const refreshThreads = useStore((s) => s.refreshThreads);

  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isStreaming = !!streamingMessageId;
  const keyReady = hasKeyFor(activeProviderId, { apiKeys, customEndpoints });
  const providerDef = getProviderDef(activeProviderId);
  const needsKey = providerDef?.requiresKey;

  // Auto-grow
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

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
        await storage.putThread({
          ...thread,
          personaId,
          systemPrompt: persona.systemPrompt,
        });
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

  // Warn early if the selected model can't see images
  const modelInfo = inferCapabilities({ id: activeModelId });
  const visionWarning = attachments.length > 0 && !modelInfo.vision;

  return (
    <div className="pointer-events-none sticky bottom-0 z-30 px-3 pb-4 pt-2 sm:px-5">
      <div className="pointer-events-auto mx-auto w-full max-w-3xl">
        <AnimatePresence>
          {attachments.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mb-2 flex flex-wrap gap-2"
            >
              {attachments.map((a) => (
                <span
                  key={a.id}
                  className="glass-inset group relative overflow-hidden rounded-xl"
                >
                  {a.dataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.dataUrl} alt={a.name} className="h-14 w-14 object-cover" />
                  )}
                  <button
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                    className="absolute right-1 top-1 rounded-md bg-black/60 p-0.5 text-white opacity-0 transition group-hover:opacity-100"
                    aria-label={`Remove ${a.name}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
              {visionWarning && (
                <span className="self-center text-xs text-amber-300">
                  “{activeModelId}” may not support images — the request could fail with HTTP 400.
                </span>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {!keyReady && needsKey && (
          <button
            onClick={() => setSettingsOpen(true, "providers")}
            className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-200 backdrop-blur transition hover:bg-amber-400/20"
          >
            <KeyRound size={12} /> Add an API key for this provider to start chatting
          </button>
        )}

        <div className="glass-strong rounded-[26px] p-2 pl-2.5 transition-shadow focus-within:shadow-[0_8px_40px_rgba(99,102,241,0.25)]">
          <div className="flex items-end gap-1.5">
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
            <button
              onClick={() => fileRef.current?.click()}
              className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/[0.08] hover:text-zinc-100"
              title="Attach image (vision models)"
            >
              <ImagePlus size={18} />
            </button>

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
              rows={1}
              placeholder="Message…  (Enter to send, Shift+Enter for a new line)"
              className="max-h-[200px] min-w-0 flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 text-zinc-100 outline-none placeholder:text-zinc-500"
            />

            {isStreaming ? (
              <button
                onClick={stop}
                className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-400/20 text-red-200 transition hover:bg-red-400/30"
                title="Stop generating"
              >
                <Square size={15} fill="currentColor" />
              </button>
            ) : (
              <button
                onClick={submit}
                disabled={!text.trim() && attachments.length === 0}
                className={cn(
                  "mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition",
                  text.trim() || attachments.length
                    ? "bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-[0_4px_16px_rgba(99,102,241,0.5)] hover:brightness-110"
                    : "bg-white/[0.06] text-zinc-500",
                )}
                title="Send"
              >
                <Send size={16} />
              </button>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2 px-1.5 pb-0.5">
            <select
              value={activePersonaId}
              onChange={(e) => void applyPersona(e.target.value)}
              className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[11px] text-zinc-300 outline-none hover:bg-white/[0.09]"
              title="System prompt / persona"
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#13151E]">
                  {p.name}
                </option>
              ))}
            </select>

            <button
              onClick={() => setThinkingEnabled(!thinkingEnabled)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition",
                thinkingEnabled
                  ? "border-violet-300/30 bg-violet-400/15 text-violet-200"
                  : "border-white/10 bg-white/[0.04] text-zinc-500 hover:text-zinc-300",
              )}
              title="Request reasoning / extended thinking where supported"
            >
              <Brain size={12} /> Thinking {thinkingEnabled ? "on" : "off"}
            </button>

            <span className="ml-auto hidden text-[11px] text-zinc-600 sm:block">
              {detectFamily(activeModelId)} · keys stay in this browser
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
