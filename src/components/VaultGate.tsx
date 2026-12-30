"use client";

import { useState } from "react";
import { KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useStore } from "@/store/useStore";
import { cn } from "@/lib/utils/cn";

const inputCls =
  "w-full rounded-[10px] border border-white/12 bg-black/30 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-white/25";
const btnPrimary =
  "inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-white disabled:opacity-50";
const btnGhost =
  "inline-flex w-full items-center justify-center rounded-[10px] border border-white/12 px-4 py-2 text-xs text-zinc-300 transition hover:bg-white/[0.05]";

/**
 * Full-screen gates for the encrypted key vault:
 * - locked (encrypted blob present, not yet unlocked this load): blocking
 *   unlock overlay — the app behind it has no keys in memory.
 * - needsSetup (legacy plaintext secrets detected): one-time prompt to set
 *   a passphrase; dismissible per session, re-offered on later loads.
 */
export function VaultGate() {
  const vaultLocked = useStore((s) => s.vaultLocked);
  const vaultNeedsSetup = useStore((s) => s.vaultNeedsSetup);
  const vaultSetupDismissed = useStore((s) => s.vaultSetupDismissed);
  const unlockVault = useStore((s) => s.unlockVault);
  const setupVault = useStore((s) => s.setupVault);
  const setVaultSetupDismissed = useStore((s) => s.setVaultSetupDismissed);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (vaultLocked) {
    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (busy || !pw) return;
      setBusy(true);
      setError(null);
      const ok = await unlockVault(pw);
      setBusy(false);
      if (ok) {
        setPw("");
      } else {
        setError("Wrong passphrase — try again.");
      }
    };
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
        <form
          onSubmit={(e) => void submit(e)}
          className="glass-strong w-full max-w-[400px] rounded-[18px] p-6"
        >
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-[12px] border border-white/12 bg-white/[0.05]">
            <Lock size={18} className="text-zinc-200" />
          </div>
          <h2 className="text-center text-[15px] font-semibold text-zinc-50">Vault locked</h2>
          <p className="mt-1.5 text-center text-[13px] leading-relaxed text-zinc-400">
            Your API keys are encrypted at rest. Enter your passphrase to unlock them for this
            session.
          </p>
          <input
            type="password"
            autoFocus
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="Passphrase"
            className={cn(inputCls, "mt-4")}
            autoComplete="current-password"
          />
          {error && <p className="mt-2 text-[12px] text-red-300">{error}</p>}
          <button type="submit" disabled={busy || !pw} className={cn(btnPrimary, "mt-4")}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
            Unlock
          </button>
          <p className="mt-3 text-center text-[11px] leading-snug text-zinc-600">
            There is no recovery for a forgotten passphrase — keys would need to be re-entered.
            Chat history is not encrypted and is unaffected either way.
          </p>
        </form>
      </div>
    );
  }

  if (vaultNeedsSetup && !vaultSetupDismissed) {
    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (busy) return;
      if (pw.length < 8) {
        setError("Use at least 8 characters.");
        return;
      }
      if (pw !== pw2) {
        setError("Passphrases do not match.");
        return;
      }
      setBusy(true);
      setError(null);
      try {
        await setupVault(pw);
        setPw("");
        setPw2("");
      } catch {
        setError("Could not set up the vault in this browser (WebCrypto required).");
      }
      setBusy(false);
    };
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
        <form
          onSubmit={(e) => void submit(e)}
          className="glass-strong w-full max-w-[400px] rounded-[18px] p-6"
        >
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-[12px] border border-white/12 bg-white/[0.05]">
            <ShieldCheck size={18} className="text-zinc-200" />
          </div>
          <h2 className="text-center text-[15px] font-semibold text-zinc-50">
            Encrypt your API keys
          </h2>
          <p className="mt-1.5 text-center text-[13px] leading-relaxed text-zinc-400">
            Your keys currently sit in plain text in this browser storage. Set a passphrase to
            encrypt them at rest (AES-GCM). You will enter it once per session to unlock.
          </p>
          <input
            type="password"
            autoFocus
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="New passphrase (8+ characters)"
            className={cn(inputCls, "mt-4")}
            autoComplete="new-password"
          />
          <input
            type="password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            placeholder="Repeat passphrase"
            className={cn(inputCls, "mt-2")}
            autoComplete="new-password"
          />
          {error && <p className="mt-2 text-[12px] text-red-300">{error}</p>}
          <button type="submit" disabled={busy} className={cn(btnPrimary, "mt-4")}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
            Encrypt keys
          </button>
          <button
            type="button"
            onClick={() => setVaultSetupDismissed(true)}
            className={cn(btnGhost, "mt-2")}
          >
            Not now
          </button>
          <p className="mt-3 text-center text-[11px] leading-snug text-zinc-600">
            There is no recovery for a forgotten passphrase — keys would need to be re-entered.
          </p>
        </form>
      </div>
    );
  }

  return null;
}
