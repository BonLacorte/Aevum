import type {
  OpenAPIObject,
  SchemaObject,
  ReferenceObject,
} from '@nestjs/swagger';
export function addGoalsProjectsOpenApi(doc: OpenAPIObject) {
  const str: SchemaObject = { type: 'string' },
    uuid: SchemaObject = { ...str, format: 'uuid' },
    time: SchemaObject = { ...str, format: 'date-time' };
  const object = (
    properties: Record<string, SchemaObject | ReferenceObject>,
    required = Object.keys(properties),
  ): SchemaObject => ({
    type: 'object',
    additionalProperties: false,
    properties,
    required,
  });
  const page = (items: SchemaObject) =>
    object({
      data: { type: 'array', items },
      page: object({ nextCursor: { ...str, nullable: true } }),
    });
  const common = {
    id: uuid,
    title: { ...str, minLength: 1, maxLength: 200 },
    description: { ...str, maxLength: 20000 },
    version: { type: 'integer' as const, minimum: 1 },
    statusChangedAt: time,
    createdAt: time,
    updatedAt: time,
  };
  const goal = object(
    {
      ...common,
      status: { ...str, enum: ['ACTIVE', 'COMPLETED', 'ABANDONED'] },
      targetDate: { ...str, format: 'date', nullable: true },
      projectCount: { type: 'integer', minimum: 0 },
      memoryCount: { type: 'integer', minimum: 0 },
    },
    [...Object.keys(common), 'status', 'targetDate'],
  );
  const project = object(
    {
      ...common,
      status: { ...str, enum: ['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'] },
      goalId: uuid,
      goal: object({ id: uuid, title: str, status: goal.properties!.status! }),
      memoryCount: { type: 'integer', minimum: 0 },
    },
    [...Object.keys(common), 'status', 'goalId'],
  );
  doc.components ??= {};
  doc.components.schemas ??= {};
  Object.assign(doc.components.schemas, { Goal: goal, Project: project });
  for (const [path, item] of Object.entries(doc.paths)) {
    const match = /^\/api\/v1\/(goals|projects)(?:\/|$)/.exec(path);
    if (!match) continue;
    const kind = match[1]!,
      schema = kind === 'goals' ? goal : project,
      collection = path === `/api/v1/${kind}`,
      related = path.endsWith('/memories');
    for (const method of ['get', 'post', 'patch', 'put', 'delete'] as const) {
      const op = item?.[method];
      if (!op) continue;
      if (method === 'put' || method === 'delete') {
        op.responses['204'] = {
          description:
            'Completed; relation membership operations are idempotent while endpoints remain owned and editable.',
        };
        continue;
      }
      const output = related
        ? page(
            object({
              memory: { $ref: '#/components/schemas/Memory' },
              linkedAt: time,
            }),
          )
        : method === 'get' && collection
          ? page(schema)
          : schema;
      op.responses[method === 'post' ? '201' : '200'] = {
        description:
          'Owner-scoped canonical resource. Counts are derived; create replay returns the original canonical response.',
        content: { 'application/json': { schema: output } },
      };
      if (method === 'get' && (collection || related)) {
        op.parameters ??= [];
        for (const [name, s] of Object.entries({
          cursor: str,
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        }))
          if (!op.parameters.some((p) => 'name' in p && p.name === name))
            op.parameters.push({
              name,
              in: 'query',
              required: false,
              schema: s as SchemaObject,
            });
        op.description = related
          ? 'All surviving related Memories, including archived/superseded; linkedAt DESC, memoryId DESC.'
          : kind === 'goals'
            ? 'Default active; targetDate ASC NULLS LAST, updatedAt DESC, id DESC.'
            : 'Default active-paused; updatedAt DESC, id DESC. Optional owned goalId filter.';
      }
    }
  }
  for (const name of [
    'GoalCreate',
    'ProjectCreate',
    'GoalPatch',
    'ProjectPatch',
  ]) {
    const s = doc.components.schemas[name];
    if (s && 'properties' in s) {
      s.additionalProperties = false;
      if (name.endsWith('Create'))
        s.required = name === 'ProjectCreate' ? ['title', 'goalId'] : ['title'];
    }
  }
}
