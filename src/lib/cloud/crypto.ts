import { b64ToBytes, bytesToB64, randomBytes } from "./encoding";

/**
 * Optional passphrase encryption for cloud backups.
 *
 * A cloud backup contains chats + API keys, so it is encrypted with
 * AES-GCM-256 (key derived from the passphrase via PBKDF2-SHA256) before
 * it leaves the device. The passphrase never leaves the browser and is
 * not stored anywhere — losing it means the cloud copy is unrecoverable.
 */

const ITERATIONS = 250_000;

export interface EncryptedBackupEnvelope {
  app: "tuffbyok";
  kind: "cloud-backup";
  encryption: "aes-gcm-256";
  kdf: "pbkdf2-sha256";
  iterations: number;
  salt: string; // base64
  iv: string; // base64
  data: string; // base64 ciphertext
}

function subtle(): SubtleCrypto {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("WebCrypto is unavailable — cloud encryption needs a secure context (HTTPS).");
  }
  return crypto.subtle;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await subtle().importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle().deriveKey(
    { name: "PBKDF2", salt: new Uint8Array(salt), iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function isEncryptedBackup(payload: string): boolean {
  try {
    const parsed = JSON.parse(payload) as Partial<EncryptedBackupEnvelope>;
    return parsed.kind === "cloud-backup" && parsed.encryption === "aes-gcm-256";
  } catch {
    return false;
  }
}

export async function encryptBackupText(plaintext: string, passphrase: string): Promise<string> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const cipher = await subtle().encrypt(
    { name: "AES-GCM", iv: new Uint8Array(iv) },
    key,
    new TextEncoder().encode(plaintext),
  );
  const envelope: EncryptedBackupEnvelope = {
    app: "tuffbyok",
    kind: "cloud-backup",
    encryption: "aes-gcm-256",
    kdf: "pbkdf2-sha256",
    iterations: ITERATIONS,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    data: bytesToB64(new Uint8Array(cipher)),
  };
  return JSON.stringify(envelope);
}

export async function decryptBackupText(payload: string, passphrase: string): Promise<string> {
  let env: EncryptedBackupEnvelope;
  try {
    env = JSON.parse(payload) as EncryptedBackupEnvelope;
  } catch {
    throw new Error("This cloud backup is corrupted (not valid JSON).");
  }
  const key = await deriveKey(passphrase, b64ToBytes(env.salt), env.iterations || ITERATIONS);
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt(
      { name: "AES-GCM", iv: new Uint8Array(b64ToBytes(env.iv)) },
      key,
      new Uint8Array(b64ToBytes(env.data)),
    );
  } catch {
    throw new Error("Could not decrypt the cloud backup — wrong passphrase?");
  }
  return new TextDecoder().decode(plain);
}
