export const AI_PROVIDER = Symbol('AI_PROVIDER');
export type ContextMessage = { role: 'user' | 'assistant'; content: string };
export interface ConversationRequest {
  instructions: string;
  messages: ContextMessage[];
  model: string;
  reasoning: 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  maxOutputTokens: number;
}
export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
}
export interface ProviderResult extends Usage {
  text: string;
  provider: string;
  model: string;
  providerResponseId?: string;
  providerRequestId?: string;
}
export type ProviderEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'result'; result: ProviderResult };
export interface AIProvider {
  readonly available: boolean;
  streamConversation(
    request: ConversationRequest,
    signal: AbortSignal,
  ): AsyncIterable<ProviderEvent>;
}
export class ProviderFailure extends Error {
  constructor(
    public readonly code: string,
    public readonly retryable = false,
    public readonly retryAfterMs?: number,
  ) {
    super(code);
  }
}
