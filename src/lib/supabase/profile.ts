import type { User } from "@supabase/supabase-js";
import { getAccessToken, getSupabase } from "./client";

/**
 * Profile helpers: display name + avatar on top of the Supabase user.
 *
 * Display names live in user_metadata (synced by Supabase across devices).
 * Avatars: the picture is downscaled client-side to a small square JPEG
 * data URL, stored on this device (localStorage override — authoritative
 * here, including an explicit "removed" state), and also written to
 * user_metadata.avatar_url best-effort so it can follow the user to other
 * devices when the metadata payload fits.
 */

const AVATAR_KEY = "tuffbyok-avatar-v1";
export const AVATAR_CHANGED_EVENT = "tuffbyok:avatar-changed";

export type AvatarRecord = { url: string | null };

export function loadAvatarRecord(): AvatarRecord | null {
  try {
    const raw = localStorage.getItem(AVATAR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AvatarRecord;
    return typeof parsed?.url === "string" || parsed?.url === null ? parsed : null;
  } catch {
    return null;
  }
}

function saveAvatarRecord(record: AvatarRecord | null) {
  try {
    if (record) localStorage.setItem(AVATAR_KEY, JSON.stringify(record));
    else localStorage.removeItem(AVATAR_KEY);
  } catch {
    // storage unavailable (private mode, quota) — avatar just won't persist
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AVATAR_CHANGED_EVENT));
  }
}

/** Display name from user_metadata, falling back to the email. */
export function userDisplayName(user: User | null): string {
  const m = user?.user_metadata ?? {};
  const name = m.display_name || m.full_name || m.name;
  if (typeof name === "string" && name.trim()) return name.trim();
  return user?.email ?? "Account";
}

/** Resolve the avatar to show: local override (if the user ever set or
 *  removed one on this device) wins over the metadata value (e.g. Google). */
export function resolveAvatarUrl(
  user: User | null,
  localRecord: AvatarRecord | null,
): string | null {
  if (localRecord) return localRecord.url;
  const url = user?.user_metadata?.avatar_url;
  return typeof url === "string" && url ? url : null;
}

/** Downscale/crop an uploaded image file to a 256×256 JPEG data URL. */
export async function fileToAvatarDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not read that image."));
      image.src = objectUrl;
    });
    const SIZE = 256;
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is unavailable in this browser.");
    ctx.fillStyle = "#18181b";
    ctx.fillRect(0, 0, SIZE, SIZE);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Update the display name (stored in Supabase user_metadata). */
export async function updateDisplayName(name: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Auth is unavailable in this environment.";
  const { error } = await sb.auth.updateUser({
    data: { display_name: name, full_name: name },
  });
  return error ? error.message : null;
}

/** Save a custom avatar: local override now, metadata sync best-effort. */
export async function setCustomAvatar(dataUrl: string): Promise<void> {
  saveAvatarRecord({ url: dataUrl });
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.auth.updateUser({ data: { avatar_url: dataUrl } });
    } catch {
      // Metadata payload may be rejected when too large — local copy remains.
    }
  }
}

/** Remove the custom avatar (reverts to the provider picture / initials). */
export async function clearCustomAvatar(): Promise<void> {
  saveAvatarRecord({ url: null });
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.auth.updateUser({ data: { avatar_url: null } });
    } catch {
      // best-effort
    }
  }
}

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; notConfigured: boolean; error: string };

/** Ask the server to permanently delete the signed-in user. The server
 *  verifies the access token (JWKS) and calls the Supabase Admin API with
 *  the server-only secret key. */
export async function deleteAccount(): Promise<DeleteAccountResult> {
  const token = await getAccessToken();
  if (!token) {
    return { ok: false, notConfigured: false, error: "You are not signed in." };
  }
  try {
    const res = await fetch("/api/account/delete", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      hint?: string;
    };
    if (res.ok) return { ok: true };
    if (res.status === 503) {
      return {
        ok: false,
        notConfigured: true,
        error:
          body.hint ??
          "Account deletion is not configured on the server (missing SUPABASE_SECRET_KEY).",
      };
    }
    return {
      ok: false,
      notConfigured: false,
      error: body.error ?? `Request failed (${res.status}).`,
    };
  } catch {
    return { ok: false, notConfigured: false, error: "Network error. Please try again." };
  }
}
