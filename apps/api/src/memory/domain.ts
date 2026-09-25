import { createHash } from 'node:crypto';
import type { MemoryEnvironment } from './config';

export const MEMORY_TYPES = [
  'FACT',
  'PREFERENCE',
  'LEARNING',
  'DECISION',
  'EXPERIENCE',
  'INTENTION',
] as const;
export const OUTCOMES = [
  'NEW',
  'DUPLICATE',
  'SUPPORTS_EXISTING',
  'UPDATES_EXISTING',
  'CONTRADICTS_EXISTING',
] as const;
export type Candidate = {
  type: (typeof MEMORY_TYPES)[number];
  content: string;
  confidence: number;
  aiImportance: number;
  validFrom: string | null;
  validUntil: string | null;
  sourceExcerpt: string | null;
  sourceStart: number | null;
  sourceEnd: number | null;
  originalTemporalExpression: string | null;
  resolvedTemporalValue: string | null;
};
export type Decision = {
  candidateIndex: number;
  outcome: (typeof OUTCOMES)[number];
  targetMemoryId: string | null;
  targetCandidateIndex: number | null;
  supersedesMemoryId: string | null;
};
export class MemoryFailure extends Error {
  constructor(
    public readonly code: string,
    public readonly retryable = false,
  ) {
    super(code);
  }
}
export const normalized = (s: string) =>
  s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
export const contentHash = (s: string) =>
  createHash('sha256').update(normalized(s)).digest('hex');
export function dateOnly(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new MemoryFailure('INVALID_DATE');
  const d = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    throw new MemoryFailure('INVALID_DATE');
  return d;
}
export function dateBounds(from: unknown, until: unknown) {
  const validFrom = dateOnly(from),
    validUntil = dateOnly(until);
  if (validFrom && validUntil && validUntil < validFrom)
    throw new MemoryFailure('INVALID_DATE_RANGE');
  return { validFrom, validUntil };
}
export function relativeDate(
  expression: string,
  timestamp: Date,
  timezone: string,
): string | null {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(timestamp);
  const p = (type: string) => parts.find((v) => v.type === type)!.value;
  const base = new Date(`${p('year')}-${p('month')}-${p('day')}T00:00:00Z`);
  const text = normalized(expression);
  let delta: number;
  if (text === 'today') delta = 0;
  else if (text === 'yesterday') delta = -1;
  else if (text === 'tomorrow') delta = 1;
  else {
    const match = /^(\d{1,3}) days? (ago|from now)$/.exec(text);
    if (!match) return null;
    delta = Number(match[1]) * (match[2] === 'ago' ? -1 : 1);
  }
  base.setUTCDate(base.getUTCDate() + delta);
  return base.toISOString().slice(0, 10);
}
export const hasSecret = (s: string) =>
  /(?:sk-(?:proj-)?[A-Za-z0-9_-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:password|passwd|api[_ -]?key|auth[_ -]?token|secret|credential)\s*(?:is|[:=])\s*\S+|Bearer\s+[A-Za-z0-9._-]{12,})/iu.test(
    s,
  );

export function extractionSchema(env: MemoryEnvironment) {
  const nullableString = { type: ['string', 'null'] };
  const properties = {
    type: { type: 'string', enum: MEMORY_TYPES },
    content: { type: 'string', minLength: 1, maxLength: env.content },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    aiImportance: { type: 'integer', minimum: 1, maximum: 5 },
    validFrom: nullableString,
    validUntil: nullableString,
    sourceExcerpt: { ...nullableString, maxLength: env.excerpt },
    sourceStart: { type: ['integer', 'null'], minimum: 0 },
    sourceEnd: { type: ['integer', 'null'], minimum: 0 },
    originalTemporalExpression: { ...nullableString, maxLength: 500 },
    resolvedTemporalValue: { ...nullableString, maxLength: 21 },
  };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['candidates'],
    properties: {
      candidates: {
        type: 'array',
        maxItems: env.candidates,
        items: {
          type: 'object',
          additionalProperties: false,
          required: Object.keys(properties),
          properties,
        },
      },
    },
  };
}
const keys = [
  'type',
  'content',
  'confidence',
  'aiImportance',
  'validFrom',
  'validUntil',
  'sourceExcerpt',
  'sourceStart',
  'sourceEnd',
  'originalTemporalExpression',
  'resolvedTemporalValue',
];
export function validateCandidates(
  value: unknown,
  source: string,
  createdAt: Date,
  timezone: string,
  env: MemoryEnvironment,
): Candidate[] {
  const invalid = () => {
    throw new MemoryFailure('INVALID_EXTRACTION_OUTPUT', true);
  };
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== 1 ||
    !('candidates' in value) ||
    !Array.isArray(value.candidates) ||
    value.candidates.length > env.candidates
  )
    return invalid();
  const result: Candidate[] = [];
  for (const entry of value.candidates) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Object.keys(entry).length !== keys.length ||
      keys.some((k) => !(k in entry))
    )
      return invalid();
    const c = entry as Candidate;
    if (
      !MEMORY_TYPES.includes(c.type) ||
      typeof c.content !== 'string' ||
      !c.content.trim() ||
      [...c.content].length > env.content ||
      typeof c.confidence !== 'number' ||
      !Number.isFinite(c.confidence) ||
      c.confidence < 0 ||
      c.confidence > 1 ||
      !Number.isInteger(c.aiImportance) ||
      c.aiImportance < 1 ||
      c.aiImportance > 5
    )
      return invalid();
    for (const [key, max] of [
      ['sourceExcerpt', env.excerpt],
      ['originalTemporalExpression', 500],
      ['resolvedTemporalValue', 21],
    ] as const)
      if (
        c[key] !== null &&
        (typeof c[key] !== 'string' || [...c[key]!].length > max)
      )
        return invalid();
    if (
      c.sourceExcerpt !== null &&
      (!c.sourceExcerpt || !source.includes(c.sourceExcerpt))
    )
      return invalid();
    if ((c.sourceStart === null) !== (c.sourceEnd === null)) return invalid();
    if (
      c.sourceStart !== null &&
      (!Number.isInteger(c.sourceStart) ||
        !Number.isInteger(c.sourceEnd) ||
        c.sourceStart < 0 ||
        c.sourceEnd! <= c.sourceStart ||
        c.sourceEnd! > [...source].length ||
        [...source].slice(c.sourceStart, c.sourceEnd!).join('') !==
          c.sourceExcerpt)
    )
      return invalid();
    try {
      dateBounds(c.validFrom, c.validUntil);
    } catch {
      return invalid();
    }
    if (
      c.originalTemporalExpression !== null &&
      !source.includes(c.originalTemporalExpression)
    )
      return invalid();
    const explicit: string[] = source.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
    const resolved = c.originalTemporalExpression
      ? relativeDate(c.originalTemporalExpression, createdAt, timezone)
      : null;
    // Never trust provider calendar arithmetic or collapse meaningful times to dates.
    const hasTime = /\b\d{1,2}:\d{2}|\b\d{1,2}\s*(?:am|pm)\b/iu.test(
      c.originalTemporalExpression ?? '',
    );
    if (hasTime && (c.validFrom || c.validUntil || c.resolvedTemporalValue))
      return invalid();
    for (const d of [c.validFrom, c.validUntil])
      if (d && d !== resolved && !explicit.includes(d)) return invalid();
    if (
      c.resolvedTemporalValue &&
      c.resolvedTemporalValue !== resolved &&
      c.resolvedTemporalValue !==
        [c.validFrom, c.validUntil].filter(Boolean).join('/')
    )
      return invalid();
    if (hasSecret(c.content) || hasSecret(c.sourceExcerpt ?? '')) continue;
    result.push({
      ...c,
      content: c.content.trim(),
      confidence: Math.round(c.confidence * 1000) / 1000,
    });
  }
  return result;
}
