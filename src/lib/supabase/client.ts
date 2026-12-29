import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client (singleton).
 *
 * Only the project URL and the *publishable* key are used here — that key is
 * designed to be public and is protected by Supabase Auth/RLS. The secret
 * (service-role) key must NEVER be imported by client code; it belongs in
 * server-only env vars if admin operations are ever needed.
 *
 * Resolution order: NEXT_PUBLIC_* env vars, then the baked-in defaults for
 * this deployment (same pattern as the Google Drive client id).
 */
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://xfvhvdedxnrikolakdle.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_3NcEPGXU3IeThPqT333vxA_lqGZBedh";

let browserClient: SupabaseClient | null = null;

/** Lazily create the browser client. Returns null during SSR/prerender. */
export function getSupabase(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // Pick up the session from the URL after OAuth / magic-link redirects.
        detectSessionInUrl: true,
      },
    });
  }
  return browserClient;
}

function redirectTo(): string {
  return typeof window !== "undefined" ? window.location.origin : SUPABASE_URL;
}

export type OAuthProvider = "google" | "github";

/** Start an OAuth flow. Resolves to an error message, or null if redirecting. */
export async function signInWithOAuth(provider: OAuthProvider): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Auth is unavailable in this environment.";
  const { error } = await sb.auth.signInWithOAuth({
    provider,
    options: { redirectTo: redirectTo() },
  });
  return error ? error.message : null;
}

/** Email a magic sign-in link. Resolves to an error message, or null if sent. */
export async function signInWithEmailLink(email: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Auth is unavailable in this environment.";
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: redirectTo() },
  });
  return error ? error.message : null;
}

export async function signOut(): Promise<void> {
  await getSupabase()?.auth.signOut();
}

/** Invalidate this session everywhere (all devices/browsers). */
export async function signOutEverywhere(): Promise<void> {
  await getSupabase()?.auth.signOut({ scope: "global" });
}

/** Current access token (for calling /api/me or Supabase REST with the user JWT). */
export async function getAccessToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}
