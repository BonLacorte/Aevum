import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
// Public transport schemas. No ORM fields or worker internals are exposed.
export function addMemoryOpenApi(doc: OpenAPIObject) {
  const str: SchemaObject = { type: 'string' },
    nullable: SchemaObject = { type: 'string', nullable: true },
    integer: SchemaObject = { type: 'integer' };
  const object = (properties: Record<string, SchemaObject>): SchemaObject => ({
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  });
  const version = object({
    id: { ...str, format: 'uuid' },
    version: integer,
    type: {
      ...str,
      enum: [
        'FACT',
        'PREFERENCE',
        'LEARNING',
        'DECISION',
        'EXPERIENCE',
        'INTENTION',
      ],
    },
    content: str,
    aiImportance: { ...integer, minimum: 1, maximum: 5 },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    validFrom: { ...nullable, format: 'date' },
    validUntil: { ...nullable, format: 'date' },
    authorKind: {
      ...str,
      enum: ['AI_EXTRACTION', 'USER_CREATED', 'USER_CORRECTION'],
    },
    createdAt: { ...str, format: 'date-time' },
  });
  const memory = object({
    id: { ...str, format: 'uuid' },
    status: { ...str, enum: ['ACTIVE', 'ARCHIVED', 'SUPERSEDED'] },
    version: integer,
    activeVersion: version,
    userImportance: { ...integer, nullable: true, minimum: 1, maximum: 5 },
    effectiveImportance: { ...integer, minimum: 1, maximum: 5 },
    supersededByMemoryId: { ...nullable, format: 'uuid' },
    createdAt: { ...str, format: 'date-time' },
    updatedAt: { ...str, format: 'date-time' },
  });
  const provenance = object({
    id: str,
    originKind: {
      ...str,
      enum: ['USER_MESSAGE', 'USER_JOURNAL', 'USER_CREATED', 'USER_CORRECTION'],
    },
    messageId: nullable,
    conversationId: nullable,
    sourceExcerpt: nullable,
    sourceStart: { ...integer, nullable: true },
    sourceEnd: { ...integer, nullable: true },
    originalTemporalExpression: nullable,
    resolvedTemporalValue: nullable,
    createdAt: { ...str, format: 'date-time' },
  });
  const processing: SchemaObject = {
    ...object({
      status: {
        ...str,
        enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
      },
      version: integer,
      candidateCount: { ...integer, nullable: true },
      retryAvailableAt: { ...nullable, format: 'date-time' },
    }),
    nullable: true,
  };
  const page = (item: SchemaObject) =>
    object({
      data: { type: 'array', items: item },
      page: object({ nextCursor: nullable }),
    });
  doc.components ??= {};
  doc.components.schemas ??= {};
  Object.assign(doc.components.schemas, {
    Memory: memory,
    MemoryVersion: version,
    MemoryProvenance: provenance,
    MemoryProcessing: processing,
  });
  const message = doc.components.schemas.MessageResponse;
  if (message && 'properties' in message) {
    message.properties!.memoryProcessing = processing;
  }
  for (const [path, item] of Object.entries(doc.paths))
    for (const method of ['get', 'post', 'patch'] as const) {
      const op = item?.[method];
      if (!op) continue;
      let schema: SchemaObject | undefined;
      if (path.includes('/memory-processing')) schema = object({ processing });
      else if (path.endsWith('/provenance')) schema = page(provenance);
      else if (path.endsWith('/versions')) schema = page(version);
      else if (/^\/api\/v1\/memories(?:\/|$)/.test(path))
        schema =
          method === 'get' && path.endsWith('/memories')
            ? page(memory)
            : memory;
      if (!schema) continue;
      const status =
        method === 'post' && !path.endsWith('/retry') ? '201' : '200';
      op.responses[status] = {
        description: 'Owner-scoped public Memory contract',
        content: { 'application/json': { schema } },
      };
      if (
        method === 'get' &&
        (path.endsWith('/memories') ||
          path.endsWith('/versions') ||
          path.endsWith('/provenance'))
      ) {
        op.parameters ??= [];
        op.parameters.push(
          {
            name: 'cursor',
            in: 'query',
            required: false,
            schema: { type: 'string' },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 },
          },
        );
        if (path.endsWith('/memories'))
          op.parameters.push(
            {
              name: 'status',
              in: 'query',
              required: false,
              schema: {
                type: 'string',
                enum: ['active', 'archived', 'superseded', 'all'],
                default: 'active',
              },
            },
            {
              name: 'type',
              in: 'query',
              required: false,
              schema: version.properties!.type!,
            },
          );
      }
    }
}
