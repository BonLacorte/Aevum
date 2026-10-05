export const EXPORT_FORMAT = 'aevum-export-v1' as const;
export const RESET_CONFIRMATION = 'DELETE ALL WORKSPACE DATA';
export const ACCOUNT_DELETE_CONFIRMATION = 'DELETE MY ACCOUNT';
export interface ResetWorkspaceRequest {
  confirmation: typeof RESET_CONFIRMATION;
}
export interface DeleteAccountRequest {
  confirmation: typeof ACCOUNT_DELETE_CONFIRMATION;
  email: string;
}
// Explicit transport allowlists, deliberately independent from persistence objects.
export const EXPORT_FIELDS = {
  account:
    'id email displayName avatarUrl timezone locale status version createdAt updatedAt',
  auth_identity:
    'id userId provider providerAccountId email createdAt updatedAt',
  conversation:
    'id userId title titleSource version createdAt updatedAt lastActivityAt archivedAt',
  message: 'id userId conversationId role content sequence createdAt',
  journal_entry: 'id userId currentVersionId version createdAt updatedAt',
  journal_entry_version:
    'id userId journalEntryId ordinal entryDate title body tags createdAt',
  goal: 'id userId title description status targetDate statusChangedAt version createdAt updatedAt',
  project:
    'id userId goalId title description status statusChangedAt version createdAt updatedAt',
  memory:
    'id userId status activeVersionId userImportance supersededByMemoryId version createdAt updatedAt',
  memory_version:
    'id userId memoryId version type content aiImportance confidence validFrom validUntil authorKind createdAt',
  memory_provenance:
    'id userId memoryVersionId originKind messageId sourceMessageRole journalEntryId journalEntryVersionId sourceExcerpt sourceStart sourceEnd originalTemporalExpression resolvedTemporalValue createdAt',
  memory_goal_relation: 'userId memoryId goalId createdAt',
  memory_project_relation: 'userId memoryId projectId createdAt',
  generation_evidence:
    'id userId assistantMessageId conversationId ordinal evidenceLabel evidenceText contextFormat source sourceCreatedAt createdAt',
} as const;
export type ExportDataType = keyof typeof EXPORT_FIELDS;
export const EXPORT_ORDER = Object.keys(EXPORT_FIELDS) as ExportDataType[];
export type ExportSource =
  | { type: 'MEMORY'; memoryId: string; memoryVersionId: string }
  | { type: 'MESSAGE'; messageId: string; role: 'USER' }
  | { type: 'GOAL'; goalId: string; resourceVersion: number }
  | { type: 'PROJECT'; projectId: string; resourceVersion: number }
  | {
      type: 'JOURNAL';
      journalEntryId: string;
      journalEntryVersionId: string;
      materialRevision: number;
      partial: boolean;
      bodyStart: number | null;
      bodyEnd: number | null;
    };
export interface ExportManifest {
  formatVersion: typeof EXPORT_FORMAT;
  snapshotAt: string;
  account: { userId: string; email: string };
  semantics: {
    scope: 'surviving_snapshot';
    timestamps: 'UTC';
    dates: 'YYYY-MM-DD';
    completionRequired: true;
    importSupported: false;
  };
  recordOrder: ExportDataType[];
}
export interface ExportCompletion {
  formatVersion: typeof EXPORT_FORMAT;
  snapshotAt: string;
  counts: Record<ExportDataType, number>;
  totalRecords: number;
}
