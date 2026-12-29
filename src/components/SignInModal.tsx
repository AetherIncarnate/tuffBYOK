"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, Mail, X } from "lucide-react";
import { BrandIcon } from "@/lib/icons/BrandIcon";
import {
  signInWithEmailLink,
  signInWithOAuth,
  type OAuthProvider,
} from "@/lib/supabase/client";
import { useSupabaseUser } from "@/lib/supabase/useSupabaseUser";
import { cn } from "@/lib/utils/cn";

export function SignInModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useSupabaseUser();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSent(false);
    setError(null);
    setSending(false);
    setOauthBusy(null);
  }, [open]);

  // Close as soon as a session lands (magic-link return, etc.).
  useEffect(() => {
    if (user) onClose();
  }, [user, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    const target = email.trim();
    if (!target || sending) return;
    setSending(true);
    setError(null);
    const err = await signInWithEmailLink(target);
    setSending(false);
    if (err) {
      setError(err);
    } else {
      setSent(true);
    }
  }

  async function startOAuth(provider: OAuthProvider) {
    if (oauthBusy) return;
    setOauthBusy(provider);
    setError(null);
    const err = await signInWithOAuth(provider);
    if (err) {
      setError(err);
      setOauthBusy(null);
    }
    // On success the browser navigates to the provider — nothing else to do.
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-strong w-full max-w-sm rounded-[20px] p-5"
          >
            <div className="mb-1 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-50">Sign in</h2>
                <p className="mt-0.5 text-[13px] leading-snug text-zinc-400">
                  Via Supabase — your chats and API keys stay on this device.
                </p>
              </div>
              <button
                onClick={onClose}
                className="shrink-0 rounded-[8px] p-1.5 text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-100"
                aria-label="Close sign-in"
              >
                <X size={16} />
              </button>
            </div>

            {sent ? (
              <div className="mt-4 flex items-start gap-3 rounded-[12px] border border-emerald-300/20 bg-emerald-400/10 p-3.5">
                <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-300" />
                <div>
                  <div className="text-sm font-medium text-emerald-100">Check your inbox</div>
                  <p className="mt-0.5 text-[13px] leading-snug text-emerald-200/80">
                    We sent a sign-in link to{" "}
                    <span className="font-medium text-emerald-100">{email.trim()}</span>. Open it
                    in this browser to finish signing in.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 grid gap-2">
                  <button
                    onClick={() => startOAuth("google")}
                    disabled={oauthBusy !== null}
                    className={cn(
                      "flex items-center justify-center gap-2.5 rounded-[10px] bg-white px-3 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-100 disabled:opacity-60",
                    )}
                  >
                    {oauthBusy === "google" ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <BrandIcon family="google" size={18} useGoogleLogo />
                    )}
                    Continue with Google
                  </button>
                  <button
                    onClick={() => startOAuth("github")}
                    disabled={oauthBusy !== null}
                    className="flex items-center justify-center gap-2.5 rounded-[10px] border border-white/[0.12] bg-zinc-900 px-3 py-2.5 text-sm font-medium text-zinc-100 transition hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {oauthBusy === "github" ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <BrandIcon family="github" size={18} />
                    )}
                    Continue with GitHub
                  </button>
                </div>

                <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wide text-zinc-500">
                  <span className="h-px flex-1 bg-white/[0.08]" />
                  or email link
                  <span className="h-px flex-1 bg-white/[0.08]" />
                </div>

                <form onSubmit={submitEmail} className="grid gap-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-[10px] border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-violet-400/40"
                  />
                  <button
                    type="submit"
                    disabled={sending || !email.trim()}
                    className="flex items-center justify-center gap-2 rounded-[10px] bg-violet-500 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-violet-400 disabled:opacity-50"
                  >
                    {sending ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                    Email me a sign-in link
                  </button>
                </form>
              </>
            )}

            {error && (
              <p className="mt-3 rounded-[10px] border border-red-300/20 bg-red-400/10 px-3 py-2 text-[13px] leading-snug text-red-200">
                {error}
              </p>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
