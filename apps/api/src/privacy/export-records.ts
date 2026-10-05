import { EXPORT_FIELDS, type ExportDataType } from '@aevum/shared';

const tables: Record<ExportDataType, string> = {
  account: 'users',
  auth_identity: 'auth_identities',
  conversation: 'conversations',
  message: 'messages',
  journal_entry: 'journal_entries',
  journal_entry_version: 'journal_entry_versions',
  goal: 'goals',
  project: 'projects',
  memory: 'memories',
  memory_version: 'memory_versions',
  memory_provenance: 'memory_provenance',
  memory_goal_relation: 'memory_goal_relations',
  memory_project_relation: 'memory_project_relations',
  generation_evidence: 'generation_evidence',
};
const ordering: Partial<Record<ExportDataType, string[]>> = {
  message: ['conversationId', 'sequence', 'id'],
  journal_entry_version: ['journalEntryId', 'ordinal', 'id'],
  memory_version: ['memoryId', 'version', 'id'],
  memory_provenance: ['memoryVersionId', 'id'],
  memory_goal_relation: ['goalId', 'memoryId'],
  memory_project_relation: ['projectId', 'memoryId'],
  generation_evidence: ['assistantMessageId', 'ordinal', 'id'],
};
const snake = (field: string) =>
  field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const column = (field: string) =>
  field === 'assistantMessageId' || field === 'conversationId'
    ? `a.${snake(field)}`
    : `e.${snake(field)}`;
const dates = new Set(['entryDate', 'targetDate', 'validFrom', 'validUntil']);
export function exportPage(
  type: ExportDataType,
  userId: string,
  after: unknown[] | null,
  limit: number,
) {
  const evidence = type === 'generation_evidence';
  const keys = ordering[type] ?? ['id'];
  const col = (f: string) => (evidence ? column(f) : `e.${snake(f)}`);
  let fields = EXPORT_FIELDS[type]
    .split(' ')
    .map((f) => {
      if (f === 'source')
        return `jsonb_strip_nulls(jsonb_build_object(
      'type', CASE WHEN e.memory_id IS NOT NULL THEN 'MEMORY' WHEN e.message_id IS NOT NULL THEN 'MESSAGE' WHEN e.goal_id IS NOT NULL THEN 'GOAL' WHEN e.project_id IS NOT NULL THEN 'PROJECT' ELSE 'JOURNAL' END,
      'memoryId', e.memory_id, 'memoryVersionId', e.memory_version_id,
      'messageId', e.message_id, 'role', e.source_message_role,
      'goalId', e.goal_id, 'projectId', e.project_id, 'resourceVersion', coalesce(e.goal_version,e.project_version),
      'journalEntryId', e.journal_entry_id, 'journalEntryVersionId', e.journal_entry_version_id,
      'materialRevision', e.journal_material_revision, 'partial', e.journal_partial)) ||
      CASE WHEN e.journal_entry_id IS NOT NULL THEN jsonb_build_object('bodyStart', e.journal_body_start, 'bodyEnd', e.journal_body_end) ELSE '{}'::jsonb END AS "source"`;
      if (f === 'contextFormat')
        return 'a.context_assembly_version AS "contextFormat"';
      const c = col(f);
      return `${dates.has(f) ? `to_char(${c}, 'YYYY-MM-DD')` : f === 'confidence' ? `${c}::float8` : c} AS "${f}"`;
    })
    .join(', ');
  // No SELECT *, provider metadata, operational rows, or expanded source content.
  fields = fields.trim();
  const from =
    `${tables[type]} e` +
    (evidence
      ? ` JOIN generation_attempts a ON a.id=e.generation_attempt_id AND a.user_id=e.user_id
    JOIN messages m ON m.id=a.assistant_message_id AND m.user_id=e.user_id AND m.conversation_id=a.conversation_id AND m.role='ASSISTANT'`
      : '');
  const params: unknown[] = [userId, ...(after ?? []), limit];
  return {
    text: `SELECT ${fields} FROM ${from} WHERE e.${type === 'account' ? 'id' : 'user_id'}=$1::uuid
      ${evidence ? "AND a.status='COMPLETED'" : ''}
      ${after ? `AND (${keys.map(col).join(',')}) > (${after.map((_, i) => '$' + (i + 2)).join(',')})` : ''}
      ORDER BY ${keys.map(col).join(',')} LIMIT $${params.length}`,
    values: params,
    cursor: (row: Record<string, unknown>) => keys.map((k) => row[k]),
  };
}
