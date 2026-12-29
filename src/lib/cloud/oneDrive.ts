import { bytesToB64Url, randomBytes } from "./encoding";

/**
 * OneDrive cloud backup via Microsoft Graph + OAuth2 PKCE (public client,
 * no secret, no MSAL dependency). The backup lives in the app's folder
 * (`Files.ReadWrite.AppFolder` → drive/special/approot), invisible in the
 * user's OneDrive UI. The user registers their own SPA app in Entra and
 * pastes the client ID into Settings; tokens (incl. refresh token) are
 * kept in localStorage alongside the app's other BYOK secrets.
 *
 * Connect flow redirects to login.microsoftonline.com and back to the
 * app origin; `handleOneDriveReturn()` completes the exchange on boot.
 */

const AUTHORIZE_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
const TOKEN_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const GRAPH = "https://graph.microsoft.com/v1.0";
const SCOPES = "openid profile offline_access Files.ReadWrite.AppFolder";
const FILE_PATH = "/me/drive/special/approot:/tuffbyok-backup.json:/content";

const TOKEN_KEY = "tuffbyok-cloud-ms";
const PKCE_KEY = "tuffbyok-cloud-ms-pkce";
export const MS_CONNECTED_FLAG = "tuffbyok-cloud-ms-just-connected";
export const MS_ERROR_FLAG = "tuffbyok-cloud-ms-error";

interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

export function redirectUri(): string {
  return `${window.location.origin}/`;
}

function readTokens(): StoredTokens | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredTokens;
    return parsed.accessToken ? parsed : null;
  } catch {
    return null;
  }
}

function storeTokens(t: StoredTokens) {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(t));
  } catch {
    /* storage unavailable */
  }
}

export function oneDriveIsConnected(): boolean {
  const t = readTokens();
  return !!t && (!!t.refreshToken || t.expiresAt > Date.now() + 30_000);
}

export function oneDriveDisconnect() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

// ─── PKCE connect ────────────────────────────────────────────────────────────

async function sha256B64Url(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToB64Url(new Uint8Array(digest));
}

/** Starts the Microsoft sign-in redirect (leaves the page). */
export async function startOneDriveConnect(clientId: string) {
  const id = clientId.trim();
  if (!id) {
    throw new Error("Enter your Microsoft app client ID first (see the setup steps below).");
  }
  if (!crypto?.subtle) {
    throw new Error("WebCrypto is unavailable — OneDrive sign-in needs a secure context (HTTPS).");
  }
  const verifier = bytesToB64Url(randomBytes(32));
  const challenge = await sha256B64Url(verifier);
  const state = bytesToB64Url(randomBytes(16));
  try {
    sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state, clientId: id }));
  } catch {
    /* sessionStorage unavailable — return handling will fail with a clear error */
  }
  const params = new URLSearchParams({
    client_id: id,
    response_type: "code",
    redirect_uri: redirectUri(),
    response_mode: "query",
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  window.location.assign(`${AUTHORIZE_URL}?${params.toString()}`);
}

async function tokenRequest(body: URLSearchParams): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || `Microsoft token request failed (HTTP ${res.status}).`,
    );
  }
  return json;
}

function persistTokenResponse(resp: TokenResponse, previousRefresh?: string) {
  const ttl = resp.expires_in ? resp.expires_in * 1000 : 3_600_000;
  storeTokens({
    accessToken: resp.access_token as string,
    refreshToken: resp.refresh_token || previousRefresh,
    expiresAt: Date.now() + ttl - 60_000,
  });
}

/**
 * Completes a pending OneDrive connect after the redirect back to the app.
 * Returns true when the URL carried an OAuth response (success or error),
 * false when this page load is a normal visit.
 */
export async function handleOneDriveReturn(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const state = params.get("state");
  const error = params.get("error");
  if (!code && !error) return false;

  // Strip OAuth params from the address bar either way.
  try {
    window.history.replaceState({}, "", window.location.pathname + window.location.hash);
  } catch {
    /* ignore */
  }

  const fail = (msg: string) => {
    try {
      sessionStorage.setItem(MS_ERROR_FLAG, msg);
    } catch {
      /* ignore */
    }
    return true;
  };

  if (error) {
    return fail(
      params.get("error_description") || params.get("error") || "OneDrive sign-in was cancelled.",
    );
  }

  let pkce: { verifier: string; state: string; clientId: string } | null = null;
  try {
    const raw = sessionStorage.getItem(PKCE_KEY);
    sessionStorage.removeItem(PKCE_KEY);
    if (raw) pkce = JSON.parse(raw);
  } catch {
    /* fall through to mismatch error */
  }
  if (!pkce || !pkce.verifier || pkce.state !== state) {
    return fail("OneDrive sign-in state mismatch — please try connecting again.");
  }

  try {
    const resp = await tokenRequest(
      new URLSearchParams({
        client_id: pkce.clientId,
        grant_type: "authorization_code",
        code: code as string,
        redirect_uri: redirectUri(),
        code_verifier: pkce.verifier,
        scope: SCOPES,
      }),
    );
    persistTokenResponse(resp);
    try {
      sessionStorage.setItem(MS_CONNECTED_FLAG, "1");
    } catch {
      /* ignore */
    }
    return true;
  } catch (e) {
    return fail(e instanceof Error ? e.message : "OneDrive sign-in failed.");
  }
}

// ─── Access token (with refresh) ─────────────────────────────────────────────

export async function getOneDriveAccessToken(clientId: string): Promise<string> {
  const stored = readTokens();
  if (stored && stored.expiresAt > Date.now() + 60_000) return stored.accessToken;
  if (stored?.refreshToken) {
    const id = clientId.trim();
    if (!id) throw new Error("Enter your Microsoft app client ID to refresh the OneDrive session.");
    const resp = await tokenRequest(
      new URLSearchParams({
        client_id: id,
        grant_type: "refresh_token",
        refresh_token: stored.refreshToken,
        scope: SCOPES,
      }),
    );
    persistTokenResponse(resp, stored.refreshToken);
    return resp.access_token as string;
  }
  throw new Error("Not connected to OneDrive — use Connect first.");
}

// ─── Graph file operations (approot) ─────────────────────────────────────────

async function graphError(res: Response, fallback: string): Promise<Error> {
  let msg = `${fallback} (HTTP ${res.status}).`;
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    if (j?.error?.message) msg = j.error.message;
  } catch {
    /* keep fallback */
  }
  return new Error(msg);
}

export async function oneDriveUpload(token: string, content: string): Promise<void> {
  const res = await fetch(`${GRAPH}${FILE_PATH}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: content,
  });
  if (!res.ok) throw await graphError(res, "OneDrive upload failed");
}

export async function oneDriveDownload(token: string): Promise<string> {
  const res = await fetch(`${GRAPH}${FILE_PATH}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) {
    throw new Error("No cloud backup found on OneDrive yet — run a backup first.");
  }
  if (!res.ok) throw await graphError(res, "OneDrive download failed");
  return res.text();
}
