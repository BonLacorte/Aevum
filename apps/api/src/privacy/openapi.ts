import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
import { EXPORT_FIELDS, EXPORT_FORMAT, EXPORT_ORDER } from '@aevum/shared';
export function addPrivacyOpenApi(doc: OpenAPIObject) {
  doc.components ??= {};
  doc.components.schemas ??= {};
  const schemas = doc.components.schemas;
  const numbers = new Set(
    'version ordinal userImportance aiImportance confidence sourceStart sourceEnd'.split(
      ' ',
    ),
  );
  const nullable = new Set(
    'displayName avatarUrl title titleSource archivedAt targetDate activeVersionId userImportance supersededByMemoryId validFrom validUntil messageId sourceMessageRole journalEntryId journalEntryVersionId sourceExcerpt sourceStart sourceEnd originalTemporalExpression resolvedTemporalValue contextFormat'.split(
      ' ',
    ),
  );
  for (const type of EXPORT_ORDER) {
    const fields = EXPORT_FIELDS[type].split(' ');
    const properties: Record<string, SchemaObject> = {};
    for (const f of fields)
      properties[f] =
        f === 'tags'
          ? { type: 'array', items: { type: 'string' } }
          : f === 'source'
            ? {
                oneOf: [
                  ['MEMORY', 'memoryId', 'memoryVersionId'],
                  ['MESSAGE', 'messageId', 'role'],
                  ['GOAL', 'goalId', 'resourceVersion'],
                  ['PROJECT', 'projectId', 'resourceVersion'],
                  [
                    'JOURNAL',
                    'journalEntryId',
                    'journalEntryVersionId',
                    'materialRevision',
                    'partial',
                    'bodyStart',
                    'bodyEnd',
                  ],
                ].map(([kind, ...names]) => ({
                  type: 'object',
                  additionalProperties: false,
                  required: ['type', ...names],
                  properties: {
                    type: { type: 'string', enum: [kind!] },
                    ...Object.fromEntries(
                      names.map((n) => [
                        n,
                        n === 'partial'
                          ? { type: 'boolean' }
                          : [
                                'resourceVersion',
                                'materialRevision',
                                'bodyStart',
                                'bodyEnd',
                              ].includes(n)
                            ? {
                                type: 'integer',
                                nullable: n.startsWith('body'),
                              }
                            : {
                                type: 'string',
                                ...(n === 'role' ? { enum: ['USER'] } : {}),
                              },
                      ]),
                    ),
                  },
                })),
              }
            : {
                type: numbers.has(f) ? 'number' : 'string',
                ...(nullable.has(f) ? { nullable: true } : {}),
                ...(f === 'sequence'
                  ? {
                      pattern: '^[0-9]+$',
                      description: 'Decimal string preserves bigint precision.',
                    }
                  : {}),
              };
    schemas[`Export_${type}`] = {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'data'],
      properties: {
        type: { type: 'string', enum: [type] },
        data: {
          type: 'object',
          additionalProperties: false,
          required: fields,
          properties,
        },
      },
    };
  }
  const common = {
    formatVersion: { type: 'string', enum: [EXPORT_FORMAT] },
    snapshotAt: { type: 'string', format: 'date-time' },
  } satisfies Record<string, SchemaObject>;
  const manifest: SchemaObject = {
    type: 'object',
    additionalProperties: false,
    required: [
      'formatVersion',
      'snapshotAt',
      'account',
      'semantics',
      'recordOrder',
    ],
    properties: {
      ...common,
      account: {
        type: 'object',
        additionalProperties: false,
        required: ['userId', 'email'],
        properties: {
          userId: { type: 'string', format: 'uuid' },
          email: { type: 'string' },
        },
      },
      semantics: {
        type: 'object',
        additionalProperties: false,
        required: [
          'scope',
          'timestamps',
          'dates',
          'completionRequired',
          'importSupported',
        ],
        properties: {
          scope: { type: 'string', enum: ['surviving_snapshot'] },
          timestamps: { type: 'string', enum: ['UTC'] },
          dates: { type: 'string', enum: ['YYYY-MM-DD'] },
          completionRequired: { type: 'boolean', enum: [true] },
          importSupported: { type: 'boolean', enum: [false] },
        },
      },
      recordOrder: {
        type: 'array',
        items: { type: 'string', enum: EXPORT_ORDER },
        minItems: EXPORT_ORDER.length,
        maxItems: EXPORT_ORDER.length,
        uniqueItems: true,
      },
    },
  };
  const completion: SchemaObject = {
    type: 'object',
    additionalProperties: false,
    required: ['formatVersion', 'snapshotAt', 'counts', 'totalRecords'],
    properties: {
      ...common,
      counts: {
        type: 'object',
        additionalProperties: false,
        required: EXPORT_ORDER,
        properties: Object.fromEntries(
          EXPORT_ORDER.map((t) => [t, { type: 'integer', minimum: 0 }]),
        ),
      },
      totalRecords: {
        type: 'integer',
        minimum: 0,
        description: 'Excludes manifest and completion records.',
      },
    },
  };
  schemas.ExportRecord = {
    oneOf: [
      ...EXPORT_ORDER.map((t) => ({
        $ref: `#/components/schemas/Export_${t}`,
      })),
      ...['manifest', 'completion'].map((type) => ({
        type: 'object' as const,
        additionalProperties: false,
        required: ['type', 'data'],
        properties: {
          type: { type: 'string' as const, enum: [type] },
          data: type === 'manifest' ? manifest : completion,
        },
      })),
    ],
  };
  const operation = doc.paths['/api/v1/privacy/export']?.post;
  if (operation) {
    operation.security = [{ session: [], csrf: [] }, { session: [] }];
    operation.description =
      'Exact allowed Origin always required. JSON uses X-CSRF-Token; the form uses the same session-bound token in exactly one csrfToken field. No query parameters. One content snapshot; session revocation aborts. No completion means incomplete.';
    operation.requestBody = {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            additionalProperties: false,
            maxProperties: 0,
          },
        },
        'application/x-www-form-urlencoded': {
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['csrfToken'],
            properties: { csrfToken: { type: 'string', writeOnly: true } },
          },
        },
      },
    };
    delete operation.responses['201'];
    operation.responses['200'] = {
      description:
        'UTF-8 JSONL attachment. Each line is one ExportRecord; manifest first, completion last. No Content-Length or durable artifact.',
      content: {
        'application/x-ndjson': {
          schema: { $ref: '#/components/schemas/ExportRecord' },
        },
      },
    };
  }
}
