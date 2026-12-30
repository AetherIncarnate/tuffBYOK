import type { StateStorage } from "zustand/middleware";

// Encryption-at-rest for API keys + custom endpoints in localStorage.
//
// Only the secrets subset of persisted settings is encrypted (AES-GCM,
// key derived from a user passphrase via PBKDF2-SHA256). Everything else in
// settings stays plaintext JSON. The derived key lives only in memory; a
// reload re-locks the vault until the passphrase is entered again.
//
// Threat model (honest version): protects against copied/shared storage
// dumps, synced profile folders, and casual access on a locked device.
// It does NOT protect against same-origin XSS or an attacker driving your
// unlocked browser — no in-page scheme can. The zustand storage wrapper
// below transparently swaps plaintext secrets for a `secretsEnc` blob on
// write and strips them back out (locked) on read.

export interface VaultSecrets {
  apiKeys: Record<string, string>;
  secondaryApiKeys: Record<string, string>;
  customEndpoints: unknown[];
}

export interface VaultBlob {
  v: 1;
  kdf: "pbkdf2-sha256";
  iter: number;
  salt: string; // base64
  iv: string; // base64
  ct: string; // base64
}

const ITERATIONS = 600_000;

let cachedKey: CryptoKey | null = null;
let cachedSalt: Uint8Array | null = null;
let pendingBlob: VaultBlob | null = null;
let plaintextPresent = false;
let lastHash = "";

function subtle(): SubtleCrypto | null {
  return (globalThis.crypto as Crypto | undefined)?.subtle ?? null;
}

export function vaultCryptoAvailable(): boolean {
  return !!subtle();
}

/** True when an encrypted blob exists but hasn't been unlocked this load. */
export function vaultIsLocked(): boolean {
  return !!pendingBlob && !cachedKey;
}

/** True when storage held plaintext secrets (legacy, pre-vault). */
export function vaultHasPlaintext(): boolean {
  return plaintextPresent;
}

function b64encode(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => {
    s += String.fromCharCode(b);
  });
  return btoa(s);
}

function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const sub = subtle();
  if (!sub) throw new Error("WebCrypto unavailable");
  const base = await sub.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return sub.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function hashSecrets(s: VaultSecrets): string {
  const str = JSON.stringify(s);
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return `${str.length}:${h}`;
}

async function encryptWithKey(
  key: CryptoKey,
  salt: Uint8Array,
  secrets: VaultSecrets,
): Promise<VaultBlob> {
  const sub = subtle();
  if (!sub) throw new Error("WebCrypto unavailable");
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await sub.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(JSON.stringify(secrets)),
  );
  return {
    v: 1,
    kdf: "pbkdf2-sha256",
    iter: ITERATIONS,
    salt: b64encode(salt),
    iv: b64encode(iv),
    ct: b64encode(new Uint8Array(ct)),
  };
}

async function decryptWithKey(key: CryptoKey, blob: VaultBlob): Promise<VaultSecrets> {
  const sub = subtle();
  if (!sub) throw new Error("WebCrypto unavailable");
  const pt = await sub.decrypt(
    { name: "AES-GCM", iv: b64decode(blob.iv) as BufferSource },
    key,
    b64decode(blob.ct) as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(pt)) as VaultSecrets;
}

/**
 * Set/replace the vault passphrase and cache the derived key. The persist
 * layer writes the ciphertext on its next cycle (store triggers one).
 */
export async function vaultSetup(secrets: VaultSecrets, passphrase: string): Promise<void> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const blob = await encryptWithKey(key, salt, secrets);
  cachedKey = key;
  cachedSalt = salt;
  pendingBlob = blob;
  plaintextPresent = false;
  lastHash = hashSecrets(secrets);
}

/** Decrypt the pending blob; throws on wrong passphrase (GCM auth failure). */
export async function vaultUnlock(passphrase: string): Promise<VaultSecrets> {
  if (!pendingBlob) throw new Error("No vault blob to unlock");
  const blob = pendingBlob;
  const salt = b64decode(blob.salt);
  const key = await deriveKey(passphrase, salt, blob.iter || ITERATIONS);
  const secrets = await decryptWithKey(key, blob);
  cachedKey = key;
  cachedSalt = salt;
  plaintextPresent = false;
  lastHash = hashSecrets(secrets);
  return secrets;
}

/** Forget the derived key (manual lock). The ciphertext blob is retained. */
export function vaultLockKey(): void {
  cachedKey = null;
  cachedSalt = null;
  lastHash = "";
}

function extractSecrets(state: Record<string, any>): VaultSecrets {
  return {
    apiKeys:
      state.apiKeys && typeof state.apiKeys === "object" ? state.apiKeys : {},
    secondaryApiKeys:
      state.secondaryApiKeys && typeof state.secondaryApiKeys === "object"
        ? state.secondaryApiKeys
        : {},
    customEndpoints: Array.isArray(state.customEndpoints)
      ? state.customEndpoints
      : [],
  };
}

function hasAnySecrets(s: VaultSecrets): boolean {
  return (
    Object.keys(s.apiKeys).length > 0 ||
    Object.keys(s.secondaryApiKeys).length > 0 ||
    s.customEndpoints.length > 0
  );
}

/**
 * zustand StateStorage that transparently encrypts the secrets fields of
 * the persisted settings (`secretsEnc` blob) and strips them back to empty
 * while locked. Locked writes always preserve the existing ciphertext.
 */
export function createVaultStorage(): StateStorage {
  return {
    async getItem(name) {
      const raw = localStorage.getItem(name);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        const state = parsed?.state;
        if (state && typeof state === "object") {
          if (typeof state.secretsEnc === "string" && state.secretsEnc) {
            try {
              pendingBlob = JSON.parse(state.secretsEnc) as VaultBlob;
            } catch {
              pendingBlob = null;
            }
            plaintextPresent = false;
            delete state.secretsEnc;
            state.apiKeys = {};
            state.secondaryApiKeys = {};
            state.customEndpoints = [];
            return JSON.stringify(parsed);
          }
          plaintextPresent = hasAnySecrets(extractSecrets(state));
          if (plaintextPresent) pendingBlob = null;
        }
      } catch {
        /* return raw below */
      }
      return raw;
    },
    async setItem(name, newValue) {
      try {
        const parsed = JSON.parse(newValue);
        const state = parsed?.state;
        if (state && typeof state === "object") {
          if (cachedKey && cachedSalt) {
            const secrets = extractSecrets(state);
            const h = hashSecrets(secrets);
            if (h !== lastHash) {
              pendingBlob = await encryptWithKey(cachedKey, cachedSalt, secrets);
              lastHash = h;
            }
            if (pendingBlob) state.secretsEnc = JSON.stringify(pendingBlob);
            delete state.apiKeys;
            delete state.secondaryApiKeys;
            delete state.customEndpoints;
            localStorage.setItem(name, JSON.stringify(parsed));
            return;
          }
          if (pendingBlob) {
            state.secretsEnc = JSON.stringify(pendingBlob);
            delete state.apiKeys;
            delete state.secondaryApiKeys;
            delete state.customEndpoints;
            localStorage.setItem(name, JSON.stringify(parsed));
            return;
          }
        }
      } catch {
        /* fall through to plain write */
      }
      localStorage.setItem(name, newValue);
    },
    removeItem(name) {
      localStorage.removeItem(name);
      cachedKey = null;
      cachedSalt = null;
      pendingBlob = null;
      plaintextPresent = false;
      lastHash = "";
    },
  };
}
