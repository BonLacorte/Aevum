export interface ConversationSummary {
  id: string;
  title: string | null;
  version: number;
  archivedAt: string | null;
  lastActivityAt: string;
}
export interface ChatMessage {
  sourceCount?: number;
  retrievalStatus?: RetrievalStatus | null;
  retrievalMode?: RetrievalMode | null;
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
    | 'context'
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
  retrievalStatus?: RetrievalStatus;
  retrievalMode?: RetrievalMode;
  preparedEvidenceCount?: number;
};
export type RetrievalStatus = 'COMPLETED' | 'DEGRADED' | 'UNAVAILABLE';
export type RetrievalMode = 'HYBRID' | 'LEXICAL_ONLY' | 'NONE';
export interface ResponseSource {
  label: string;
  kind: 'MEMORY' | 'MESSAGE' | 'GOAL' | 'PROJECT' | 'JOURNAL';
  journalEntryId?: string | null;
  journalEntryVersionId?: string | null;
  journalMaterialRevision?: number | null;
  journalPartial?: boolean | null;
  journalBodyStart?: number | null;
  journalBodyEnd?: number | null;
  journalSnapshot?: {
    kind: 'JOURNAL';
    entryDate: string;
    title: string | null;
    body: string;
    partial: boolean;
  } | null;
  goalId?: string | null;
  projectId?: string | null;
  resourceVersion?: number | null;
  currentResourceVersion?: number | null;
  changedSinceResponse?: boolean;
  snapshot?: {
    title: string;
    description: string;
    status: string;
    targetDate?: string | null;
  } | null;
  text: string;
  createdAt: string;
  memoryId: string | null;
  memoryVersionId: string | null;
  memoryVersion: number | null;
  memoryType: string | null;
  historical: boolean;
  validFrom: string | null;
  validUntil: string | null;
  messageId: string | null;
  conversationId: string | null;
  conversationTitle: string | null;
}
export interface SourcesResponse {
  data: ResponseSource[];
}
