// ─── Core domain types ────────────────────────────────────────────────────────
// Kept backend-agnostic: these shapes map 1:1 to future API resources.

export type Role = "system" | "user" | "assistant";

export type ProviderKind = "openai" | "anthropic" | "gemini" | "custom";

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  /** data URL for images (stored in IndexedDB alongside the message) */
  dataUrl?: string;
}

export type ErrorKind =
  | "auth"
  | "rate_limit"
  | "insufficient_balance"
  | "model_gone"
  | "context_length"
  | "content_filter"
  | "overloaded"
  | "timeout"
  | "bad_request"
  | "network"
  | "not_found"
  | "server"
  | "aborted"
  | "unknown";

export interface MessageError {
  kind: ErrorKind;
  title: string;
  message: string;
  status?: number;
  code?: string;
  providerId?: string;
  modelId?: string;
  retryAfterSeconds?: number;
  /** raw upstream payload, shown in the collapsible diagnostics drawer */
  raw?: unknown;
  /** true when the failure looks like a browser CORS block */
  looksLikeCors?: boolean;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: Role;
  content: string;
  reasoning?: string;
  createdAt: number;
  modelId?: string;
  providerId?: string;
  attachments?: Attachment[];
  error?: MessageError;
  /** epoch ms when thinking started (for the live timer) */
  thinkingStartedAt?: number;
  thinkingMs?: number;
  latencyMs?: number;
  tokens?: { prompt?: number; completion?: number };
  /** set on edit-and-branch descendants */
  branchedFromThreadId?: string;
}

export interface Thread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  providerId: string;
  modelId: string;
  systemPrompt: string;
  personaId?: string;
}

export interface ModelInfo {
  id: string;
  name?: string;
  contextLength?: number;
  /** human-readable pricing (e.g. OpenRouter) */
  pricing?: string;
  reasoning?: boolean;
  vision?: boolean;
  /** zero-cost model (":free" suffix ids, $0 pricing, free tiers) */
  free?: boolean;
}

/** A user-defined OpenAI-compatible endpoint (LiteLLM, Portkey, Cloudflare AI GW…) */
export interface CustomEndpoint {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  headers?: string; // JSON string of extra headers
  useProxy: boolean;
}

export interface Persona {
  id: string;
  name: string;
  systemPrompt: string;
}

export interface ResolvedProvider {
  /** registry id, or `custom:<endpointId>` */
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey: string;
  useProxy: boolean;
  extraHeaders?: Record<string, string>;
  isRouter: boolean;
  isCustom: boolean;
  docsUrl?: string;
  keyHelpUrl?: string;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
