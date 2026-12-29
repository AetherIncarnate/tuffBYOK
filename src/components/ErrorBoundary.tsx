"use client";

import React from "react";

/**
 * Last-resort render boundary: a corrupt persisted state / IndexedDB row
 * must never white-screen the app (the classic Next "client-side
 * exception" page). Shows a recoverable panel with reload and a
 * clear-local-data escape hatch instead.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[TuffBYOK] render error:", error, info.componentStack);
  }

  clearLocalData = () => {
    try {
      localStorage.removeItem("tuffbyok-settings");
    } catch {
      /* storage unavailable */
    }
    try {
      indexedDB.deleteDatabase("tuffbyok");
    } catch {
      /* indexedDB unavailable */
    }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="relative z-10 flex min-h-dvh items-center justify-center px-4">
          <div className="glass-strong w-full max-w-md rounded-[18px] p-6 text-center">
            <p className="text-base font-semibold tracking-tight text-zinc-50">
              TuffBYOK hit a snag loading
            </p>
            <p className="mt-2 text-sm leading-6 text-zinc-400">
              A render error stopped the workspace. Your API keys and chats are
              stored locally in this browser — reloading usually fixes it. If it
              persists, clearing local data resets the app (keys/chats on this
              device will be removed).
            </p>
            <p className="mt-3 break-all rounded-[10px] border border-white/[0.08] bg-black/40 px-3 py-2 font-mono text-[11px] text-zinc-400">
              {this.state.error.message}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                onClick={() => window.location.reload()}
                className="rounded-[8px] bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-500"
              >
                Reload
              </button>
              <button
                onClick={this.clearLocalData}
                className="rounded-[8px] border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-zinc-300 transition hover:bg-white/[0.08]"
              >
                Clear local data &amp; reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
