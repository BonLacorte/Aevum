import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
export function addJournalOpenApi(doc: OpenAPIObject) {
  const s: SchemaObject = { type: 'string' },
    uuid: SchemaObject = { ...s, format: 'uuid' },
    integer: SchemaObject = { type: 'integer', minimum: 1 };
  const object = (properties: Record<string, SchemaObject>): SchemaObject => ({
    type: 'object',
    additionalProperties: false,
    properties,
    required: Object.keys(properties),
  });
  const summary = object({
    id: uuid,
    ordinal: integer,
    entryDate: { ...s, format: 'date' },
    title: { ...s, nullable: true, maxLength: 200 },
    tags: {
      type: 'array',
      maxItems: 20,
      items: { ...s, minLength: 1, maxLength: 50 },
    },
    createdAt: { ...s, format: 'date-time' },
  });
  const snapshot = object({
    ...(summary.properties as Record<string, SchemaObject>),
    body: { ...s, minLength: 1, maxLength: 20000 },
  });
  const processing: SchemaObject = {
    type: 'object',
    nullable: true,
    additionalProperties: false,
    required: ['status', 'version', 'candidateCount', 'retryAvailableAt'],
    properties: {
      status: { ...s, enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'] },
      version: integer,
      candidateCount: { type: 'integer', nullable: true, minimum: 0 },
      retryAvailableAt: { ...s, format: 'date-time', nullable: true },
    },
  };
  const metadata = {
    id: uuid,
    version: integer,
    createdAt: { ...s, format: 'date-time' },
    updatedAt: { ...s, format: 'date-time' },
  };
  const view = object({ ...metadata, currentVersion: snapshot, processing });
  const listView = object({ ...metadata, currentVersion: summary });
  const page = (item: SchemaObject) =>
    object({
      data: { type: 'array', items: item },
      page: object({ nextCursor: { ...s, nullable: true } }),
    });
  doc.components ??= {};
  doc.components.schemas ??= {};
  Object.assign(doc.components.schemas, {
    JournalSnapshot: snapshot,
    JournalHistory: summary,
    JournalView: view,
    JournalList: page(listView),
  });
  for (const [path, item] of Object.entries(doc.paths)) {
    if (!path.includes('/journal-entries')) continue;
    for (const method of ['get', 'post', 'patch'] as const) {
      const op = item?.[method];
      if (!op) continue;
      const schema =
        path.endsWith('/retry') || path.endsWith('/memory-processing')
          ? object({ processing })
          : path.endsWith('/versions')
            ? page(summary)
            : path.endsWith('/versions/{versionId}')
              ? snapshot
              : method === 'get' && path.endsWith('/journal-entries')
                ? page(listView)
                : view;
      const status =
        method === 'post' && !path.endsWith('/retry') ? '201' : '200';
      op.responses[status] = {
        description: 'Owned Journal response',
        content: { 'application/json': { schema } },
      };
    }
  }
  const provenance = doc.components.schemas.MemoryProvenance;
  if (provenance && 'properties' in provenance && provenance.properties) {
    provenance.properties.journalEntryId = { ...uuid, nullable: true };
    provenance.properties.journalEntryVersionId = { ...uuid, nullable: true };
  }
}
