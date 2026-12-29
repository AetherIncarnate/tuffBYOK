"use client";

import { useState } from "react";
import { LogIn, LogOut } from "lucide-react";
import { signOut } from "@/lib/supabase/client";
import { useSupabaseUser } from "@/lib/supabase/useSupabaseUser";
import { SignInModal } from "./SignInModal";

/** Header sign-in button / account chip. Signed out → opens the Supabase
 *  sign-in modal; signed in → avatar chip with email + sign-out menu. */
export function AuthButton() {
  const { user, loading } = useSupabaseUser();
  const [signInOpen, setSignInOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  if (loading) {
    return <div className="glass h-9 w-9 shrink-0 animate-pulse rounded-[10px]" aria-hidden />;
  }

  if (!user) {
    return (
      <>
        <button
          onClick={() => setSignInOpen(true)}
          className="glass inline-flex h-9 shrink-0 items-center gap-2 rounded-[10px] px-3 text-[13px] text-zinc-200 transition hover:border-white/[0.12] hover:text-zinc-50"
          title="Sign in with Supabase"
        >
          <LogIn size={15} className="text-zinc-400" />
          <span className="hidden sm:inline">Sign in</span>
        </button>
        <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
      </>
    );
  }

  const email = user.email ?? "";
  const initial = (email.trim()[0] ?? "?").toUpperCase();
  const provider = user.app_metadata?.provider as string | undefined;

  return (
    <div className="relative shrink-0">
      <button
        onClick={() => setMenuOpen((v) => !v)}
        title={email || "Account"}
        aria-label="Account menu"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-[13px] font-semibold text-white shadow-[0_0_0_1px_rgba(255,255,255,0.12)] transition hover:brightness-110"
      >
        {initial}
      </button>
      {menuOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
          <div className="glass-strong absolute right-0 top-[calc(100%+8px)] z-50 w-64 max-w-[calc(100vw-16px)] rounded-[14px] p-3">
            <div className="px-1">
              <div className="truncate text-sm font-medium text-zinc-50">
                {email || "Signed in"}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                via Supabase{provider ? ` · ${provider}` : ""}
              </div>
            </div>
            <button
              onClick={async () => {
                setMenuOpen(false);
                await signOut();
              }}
              className="mt-3 flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] text-zinc-300 transition hover:bg-white/[0.07] hover:text-zinc-50"
            >
              <LogOut size={14} className="text-zinc-500" />
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
