import type { MediaPart, ModelInfo, ResolvedProvider, ToolCallRecord } from "../types";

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
  /** generated media (images/video/audio) returned by the model */
  media?: MediaPart[];
  /** tool/function calls emitted by the model (completed calls; may repeat
   *  the same id later with a result attached) */
  toolCalls?: ToolCallRecord[];
  /** base64 audio chunk for streamed audio replies (accumulated by the engine) */
  audioData?: string;
}

export interface ChatCompletionRequest {
  provider: ResolvedProvider;
  modelId: string;
  messages: WireMessage[];
  system?: string;
  temperature?: number;
  thinkingEnabled?: boolean;
  /** enable server-side web search where the provider/model supports it */
  webSearch?: boolean;
  /** when set, request an audio reply in this voice (OpenAI audio models) */
  audioVoice?: string;
  signal?: AbortSignal;
}

export interface ProviderAdapter {
  fetchModels(provider: ResolvedProvider): Promise<ModelInfo[]>;
  streamChat(req: ChatCompletionRequest): AsyncGenerator<StreamChunk>;
}
