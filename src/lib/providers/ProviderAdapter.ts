import type { ModelInfo, ResolvedProvider } from "../types";

/**
 * ProviderAdapter — the single seam between the UI/store and model APIs.
 * Implement once per wire format (OpenAI-compatible, Anthropic, Gemini);
 * every router/provider in the registry maps to one of these adapters.
 * A future server-side adapter can implement the same interface.
 */
export interface WireMessage {
  role: "system" | "user" | "assistant";
  content: string;
  /** image data URLs for vision-capable models */
  images?: string[];
}

export interface StreamChunk {
  content?: string;
  reasoning?: string;
  usage?: { prompt?: number; completion?: number };
}

export interface ChatCompletionRequest {
  provider: ResolvedProvider;
  modelId: string;
  messages: WireMessage[];
  system?: string;
  temperature?: number;
  thinkingEnabled?: boolean;
  signal?: AbortSignal;
}

export interface ProviderAdapter {
  fetchModels(provider: ResolvedProvider): Promise<ModelInfo[]>;
  streamChat(req: ChatCompletionRequest): AsyncGenerator<StreamChunk>;
}
