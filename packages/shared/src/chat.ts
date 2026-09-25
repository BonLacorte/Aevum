export interface ConversationSummary {
  id: string;
  title: string | null;
  version: number;
  archivedAt: string | null;
  lastActivityAt: string;
}
export interface ChatMessage {
  memoryProcessing?: import('./memory').MemoryProcessing | null;
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  sequence: string;
  createdAt: string;
}
export interface Page<T> {
  data: T[];
  page: { nextCursor: string | null };
}
export interface AttemptState {
  id: string;
  userMessageId: string | null;
  status: 'GENERATING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  assistantMessageId: string | null;
  failureCode: string | null;
  startedAt: string;
  deadlineAt: string;
}
export interface ChatGenerationState {
  activeAttempt: AttemptState | null;
  latestAttempt: AttemptState | null;
  userMessageId: string | null;
  eligible: boolean;
  reason: string | null;
  reconcileAfterMs: number;
}
export type ChatGenerationEvent = {
  type:
    | 'started'
    | 'text_delta'
    | 'completed'
    | 'failed'
    | 'cancelled'
    | 'generated_but_not_saved'
    | 'save_status_unconfirmed';
  requestId: string;
  generationAttemptId: string;
  userMessageId?: string;
  assistantMessageId?: string | null;
  text?: string;
  code?: string;
  retryable?: boolean;
};
