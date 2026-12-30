"use client";

import { useState } from "react";
import { KeyRound, Loader2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { useStore } from "@/store/useStore";
import { cn } from "@/lib/utils/cn";

const inputCls =
  "w-full rounded-[10px] border border-white/12 bg-black/30 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-white/25";
const btnPrimary =
  "inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 transition hover:bg-white disabled:opacity-50";
const btnGhost =
  "inline-flex w-full items-center justify-center rounded-[10px] border border-white/12 px-4 py-2 text-xs text-zinc-300 transition hover:bg-white/[0.05]";

/**
 * Full-screen gates for the key vault:
 * - needsPassphrase: a passphrase vault that hasn't been opened this load.
 *   Blocking — the app behind it holds no keys in memory.
 * - deviceKeyMissing: device-key ciphertext whose key is gone. Informational.
 * - needsSetup: keys are protected by the device key only; offer the stronger
 *   passphrase mode once, then remember the answer.
 */
export function VaultGate() {
  const vaultNeedsPassphrase = useStore((s) => s.vaultNeedsPassphrase);
  const vaultNeedsSetup = useStore((s) => s.vaultNeedsSetup);
  const vaultSetupDismissed = useStore((s) => s.vaultSetupDismissed);
  const vaultPromptDismissed = useStore((s) => s.vaultPromptDismissed);
  const vaultDeviceKeyMissing = useStore((s) => s.vaultDeviceKeyMissing);
  const vaultReady = useStore((s) => s.vaultReady);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const hasSecrets = useStore(
    (s) =>
      Object.keys(s.apiKeys).length +
        Object.keys(s.secondaryApiKeys).length +
        s.customEndpoints.length >
      0,
  );
  const unlockVault = useStore((s) => s.unlockVault);
  const setupVault = useStore((s) => s.setupVault);
  const setVaultSetupDismissed = useStore((s) => s.setVaultSetupDismissed);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeSeen, setNoticeSeen] = useState(false);

  if (vaultNeedsPassphrase) {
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

  if (vaultDeviceKeyMissing && !noticeSeen) {
    return (
      <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
        <div className="glass-strong w-full max-w-[400px] rounded-[18px] p-6">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-[12px] border border-white/12 bg-white/[0.05]">
            <ShieldAlert size={18} className="text-amber-300" />
          </div>
          <h2 className="text-center text-[15px] font-semibold text-zinc-50">
            Stored keys could not be opened
          </h2>
          <p className="mt-1.5 text-center text-[13px] leading-relaxed text-zinc-400">
            Your keys were encrypted with this browser&apos;s device key, and that key is no longer
            here — clearing site data, a new profile, or a copied settings file without its
            IndexedDB all do this. The encrypted copy cannot be recovered, so please re-enter your
            API keys in Settings.
          </p>
          <button
            type="button"
            onClick={() => setNoticeSeen(true)}
            className={cn(btnPrimary, "mt-4")}
          >
            Got it
          </button>
          <p className="mt-3 text-center text-[11px] leading-snug text-zinc-600">
            Chats, settings and personas are untouched — only the keys were encrypted.
          </p>
        </div>
      </div>
    );
  }

  // Never pop this over the Settings modal — that is where keys get pasted.
  if (
    vaultReady &&
    vaultNeedsSetup &&
    hasSecrets &&
    !settingsOpen &&
    !vaultSetupDismissed &&
    !vaultPromptDismissed
  ) {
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
            Protect your API keys with a passphrase
          </h2>
          <p className="mt-1.5 text-center text-[13px] leading-relaxed text-zinc-400">
            Your keys are already encrypted with a key stored in this browser, so storage dumps and
            exports are unreadable. A passphrase goes further: the key is derived from something
            only you know, so nobody who gets this browser profile can decrypt them. You enter it
            once per session.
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
            Use a passphrase
          </button>
          <button
            type="button"
            onClick={() => setVaultSetupDismissed(true)}
            className={cn(btnGhost, "mt-2")}
          >
            Keep device-key encryption
          </button>
          <p className="mt-3 text-center text-[11px] leading-snug text-zinc-600">
            There is no recovery for a forgotten passphrase — keys would need to be re-entered. You
            can switch modes any time in Settings → Account.
          </p>
        </form>
      </div>
    );
  }

  return null;
}
