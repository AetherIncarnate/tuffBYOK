/**
 * Google Drive cloud backup via the Drive v3 API.
 *
 * Uses Google Identity Services (GIS) token flow with the narrow
 * `drive.appdata` scope: the backup lives in the app-only hidden
 * `appDataFolder`, invisible in the user's Drive UI and only readable
 * by this app under the user's own OAuth client ID. No client secret,
 * no backend — the user registers their own OAuth client (Web) and
 * pastes the client ID into Settings. Access tokens live in
 * sessionStorage only (GIS issues no refresh token; they expire ~1h).
 */

const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const TOKEN_KEY = "tuffbyok-cloud-google";
const BACKUP_NAME = "tuffbyok-backup.json";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";

interface StoredToken {
  accessToken: string;
  expiresAt: number;
  /** Account the token was granted to (best-effort, for display) */
  email?: string;
}

function readStoredToken(): StoredToken | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredToken;
    if (!parsed.accessToken || !parsed.expiresAt || parsed.expiresAt < Date.now() + 30_000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function storeToken(accessToken: string, expiresAt: number, email?: string) {
  try {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ accessToken, expiresAt, email }));
  } catch {
    /* sessionStorage unavailable — token stays in memory for this call */
  }
}

/** Email of the account the current token belongs to, when known. */
export function googleAccountEmail(): string | null {
  return readStoredToken()?.email ?? null;
}

/** Best-effort account email for a fresh token (display only; never blocks connect). */
async function googleFetchAccountEmail(token: string): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(
      "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)",
      { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { user?: { emailAddress?: string } };
    return json?.user?.emailAddress ?? null;
  } catch {
    return null;
  }
}

export function googleIsConnected(): boolean {
  return readStoredToken() !== null;
}

export async function googleDisconnect() {
  const raw = (() => {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  })();
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
  if (raw) {
    try {
      const { accessToken } = JSON.parse(raw) as StoredToken;
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: accessToken }),
      });
    } catch {
      /* revocation is best-effort */
    }
  }
}

// ─── GIS loading + token client ──────────────────────────────────────────────

let gisPromise: Promise<void> | null = null;

function loadGis(): Promise<void> {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise<void>((resolve, reject) => {
    const w = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
    if (w.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisPromise = null;
      reject(new Error("Could not load Google Identity Services — check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

/** Opens the Google account/consent popup and resolves with an access token. */
export async function googleConnect(clientId: string): Promise<string> {
  const id = clientId.trim();
  if (!id) {
    throw new Error("Enter your Google OAuth client ID first (see the setup steps below).");
  }
  await loadGis();
  const google = (window as unknown as { google: { accounts: { oauth2: never } } }).google;
  return new Promise<string>((resolve, reject) => {
    const oauth2 = google.accounts.oauth2 as unknown as {
      initTokenClient: (cfg: object) => { requestAccessToken: (o?: object) => void };
    };
    const client = oauth2.initTokenClient({
      client_id: id,
      scope: SCOPE,
      callback: async (resp: GisTokenResponse) => {
        if (resp?.error || !resp?.access_token) {
          reject(
            new Error(resp?.error_description || resp?.error || "Google sign-in failed."),
          );
          return;
        }
        const ttl = resp.expires_in ? resp.expires_in * 1000 : 3_600_000;
        const token = resp.access_token;
        const email = await googleFetchAccountEmail(token);
        storeToken(token, Date.now() + ttl - 60_000, email ?? undefined);
        resolve(token);
      },
      error_callback: (err: { message?: string }) =>
        reject(new Error(err?.message || "Google sign-in was closed or blocked.")),
    });
    // Force the account chooser + consent: with several Google accounts
    // signed in, the silent default would reuse whichever account Google
    // picks — often not the one this OAuth client belongs to (project
    // owner / consent-screen test user), which errors out.
    client.requestAccessToken({ prompt: "select_account consent" });
  });
}

/** Stored token if still valid, otherwise runs the connect popup. */
export async function googleGetAccessToken(clientId: string): Promise<string> {
  const stored = readStoredToken();
  if (stored) return stored.accessToken;
  return googleConnect(clientId);
}

// ─── Drive file operations (appDataFolder) ───────────────────────────────────

async function driveError(res: Response, fallback: string): Promise<Error> {
  let msg = `${fallback} (HTTP ${res.status}).`;
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    if (j?.error?.message) msg = j.error.message;
  } catch {
    /* keep fallback */
  }
  return new Error(msg);
}

interface DriveFileRef {
  id: string;
  name?: string;
  modifiedTime?: string;
}

async function findBackupFile(token: string): Promise<DriveFileRef | null> {
  const q = encodeURIComponent(`name = '${BACKUP_NAME}' and trashed = false`);
  const res = await fetch(
    `${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=5`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) throw await driveError(res, "Google Drive lookup failed");
  const json = (await res.json()) as { files?: DriveFileRef[] };
  return json.files?.[0] ?? null;
}

export async function googleUpload(token: string, content: string): Promise<void> {
  const existing = await findBackupFile(token);
  if (existing) {
    const res = await fetch(`${UPLOAD_API}/files/${existing.id}?uploadType=media`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: content,
    });
    if (!res.ok) throw await driveError(res, "Google Drive upload failed");
    return;
  }

  const boundary = `tuffbyok-${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({ name: BACKUP_NAME, parents: ["appDataFolder"] });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--\r\n`;
  const res = await fetch(`${UPLOAD_API}/files?uploadType=multipart`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw await driveError(res, "Google Drive upload failed");
}

export async function googleDownload(token: string): Promise<string> {
  const file = await findBackupFile(token);
  if (!file) {
    throw new Error("No cloud backup found on Google Drive yet — run a backup first.");
  }
  const res = await fetch(`${API}/files/${file.id}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw await driveError(res, "Google Drive download failed");
  return res.text();
}
