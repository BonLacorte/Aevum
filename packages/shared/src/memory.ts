export type MemoryType =
  'FACT' | 'PREFERENCE' | 'LEARNING' | 'DECISION' | 'EXPERIENCE' | 'INTENTION';
export type MemoryStatus = 'ACTIVE' | 'ARCHIVED' | 'SUPERSEDED';
export interface MemoryVersionView {
  id: string;
  version: number;
  type: MemoryType;
  content: string;
  aiImportance: number;
  confidence: number;
  validFrom: string | null;
  validUntil: string | null;
  authorKind: 'AI_EXTRACTION' | 'USER_CORRECTION' | 'USER_CREATED';
  createdAt: string;
}
export interface MemoryView {
  id: string;
  status: MemoryStatus;
  version: number;
  activeVersion: MemoryVersionView;
  userImportance: number | null;
  effectiveImportance: number;
  supersededByMemoryId: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface ProvenanceView {
  id: string;
  originKind:
    'USER_MESSAGE' | 'USER_JOURNAL' | 'USER_CREATED' | 'USER_CORRECTION';
  journalEntryId?: string | null;
  journalEntryVersionId?: string | null;
  messageId: string | null;
  conversationId: string | null;
  sourceExcerpt: string | null;
  sourceStart: number | null;
  sourceEnd: number | null;
  originalTemporalExpression: string | null;
  resolvedTemporalValue: string | null;
  createdAt: string;
}
export interface MemoryProcessing {
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  version: number;
  candidateCount: number | null;
  retryAvailableAt: string | null;
}
export interface MemoryInput {
  type: MemoryType;
  content: string;
  validFrom?: string | null;
  validUntil?: string | null;
  userImportance?: number | null;
}
