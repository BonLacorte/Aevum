import { Inject, Injectable } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { purposeKey } from '../http/crypto';
import { Problem } from '../http/problem';
import { CursorService } from '../core/cursor.service';
import type { AuthContext } from '../auth/auth-context';
import {
  SEARCH_ENV,
  INDEX_VERSION,
  JOURNAL_INDEX_VERSION,
  GOAL_PROJECT_INDEX_VERSION,
  type SearchEnvironment,
} from './config';
import { RetrievalService } from './retrieval';
import { SearchQuery, searchFilters } from './contracts';
import { searchableMarkdown } from './text';

type Position = {
  scope: string;
  configuration: string;
  mode: string;
  anchor: number;
  offset: number;
  expires: number;
};
const invalidCursor = () =>
  new Problem(
    422,
    'INVALID_CURSOR',
    'Search changed or expired. Run a fresh Search.',
  );
@Injectable()
export class PublicSearchService {
  constructor(
    @Inject(RetrievalService) private retrieval: RetrievalService,
    @Inject(SEARCH_ENV) private env: SearchEnvironment,
    @Inject(ENVIRONMENT) private environment: Environment,
    @Inject(CursorService) private cursors: CursorService,
  ) {}
  private configuration() {
    const safe = { ...this.env, key: undefined };
    // Only the digest is carried in the cursor; provider credentials never participate.
    return createHash('sha256')
      .update(
        JSON.stringify({
          version: 'user-search-v2',
          projection: [
            INDEX_VERSION,
            GOAL_PROJECT_INDEX_VERSION,
            JOURNAL_INDEX_VERSION,
          ],
          ...safe,
        }),
      )
      .digest('hex');
  }
  private async decode(
    value: string,
    scope: string,
    configuration: string,
  ): Promise<Position> {
    try {
      const { jwtDecrypt } = await import('jose');
      const { payload } = await jwtDecrypt(
        value,
        purposeKey(this.environment.authSecret, 'search-cursor'),
        {
          keyManagementAlgorithms: ['dir'],
          contentEncryptionAlgorithms: ['A256GCM'],
        },
      );
      const p = payload as unknown as Position;
      if (
        p.scope !== scope ||
        p.configuration !== configuration ||
        !['HYBRID', 'LEXICAL_ONLY'].includes(p.mode) ||
        !Number.isSafeInteger(p.anchor) ||
        p.anchor > Date.now() ||
        !Number.isSafeInteger(p.offset) ||
        p.offset < 0 ||
        p.offset > 400 ||
        !Number.isSafeInteger(p.expires) ||
        p.expires <= Date.now()
      )
        throw invalidCursor();
      return p;
    } catch {
      throw invalidCursor();
    }
  }
  private async encode(position: Position) {
    const { EncryptJWT } = await import('jose');
    return new EncryptJWT({ ...position })
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setExpirationTime(Math.ceil(position.expires / 1000))
      .encrypt(purposeKey(this.environment.authSecret, 'search-cursor'));
  }
  async search(auth: AuthContext, q: SearchQuery, signal: AbortSignal) {
    if (
      typeof q.q !== 'string' ||
      !q.q.trim() ||
      this.retrieval.queryTooLarge(q.q)
    )
      throw new Problem(
        422,
        'RETRIEVAL_QUERY_INVALID',
        'Enter a nonblank Search query within 2000 characters and 2048 tokens.',
      );
    const filters = searchFilters(q),
      limit = this.cursors.limit(q);
    if (limit > 100)
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Search page size cannot exceed 100.',
      );
    const scope = createHmac(
      'sha256',
      purposeKey(this.environment.authSecret, 'search-query'),
    )
      .update(
        JSON.stringify({ owner: auth.userId, query: q.q, filters, limit }),
      )
      .digest('hex');
    const configuration = this.configuration();
    const cursor = q.cursor
      ? await this.decode(q.cursor, scope, configuration)
      : null;
    const anchor = cursor?.anchor ?? Date.now();
    const result = await this.retrieval.retrieve(
      auth,
      {
        ...filters,
        query: q.q,
        purpose: 'USER_SEARCH',
        window: true,
        rankingTime: anchor,
      },
      signal,
    );
    if (cursor && result.mode !== cursor.mode) throw invalidCursor();
    const offset = cursor?.offset ?? 0;
    const data = await Promise.all(
      result.hits.slice(offset, offset + limit).map(async (h) => {
        const m = h.canonicalMetadata;
        const structured =
          h.sourceType === 'GOAL' || h.sourceType === 'PROJECT';
        const snapshot = structured
          ? (JSON.parse(h.contentOrSnippet) as {
              title: string;
              description: string;
            })
          : null;
        const plain = await searchableMarkdown(
          snapshot ? snapshot.description : h.contentOrSnippet,
        );
        const href =
          h.sourceType === 'JOURNAL'
            ? `/journal?entry=${h.sourceId}`
            : h.sourceType === 'GOAL'
              ? `/goals?goal=${h.sourceId}`
              : h.sourceType === 'PROJECT'
                ? `/projects?project=${h.sourceId}`
                : h.sourceType === 'MEMORY'
                  ? `/memories?memory=${h.sourceId}`
                  : `/?conversation=${m.conversationId}&message=${h.sourceId}`;
        return {
          kind: h.sourceType,
          id: h.sourceId,
          ...(h.sourceType === 'JOURNAL'
            ? { entryDate: m.entryDate, tags: m.tags }
            : {}),
          title:
            h.sourceType === 'JOURNAL'
              ? (m.title ?? null)
              : (snapshot?.title ??
                m.title ??
                (h.sourceType === 'MEMORY'
                  ? 'Memory'
                  : 'Conversation message')),
          snippet:
            h.sourceType === 'JOURNAL'
              ? journalSnippet(h.contentOrSnippet, q.q, this.env.snippet)
              : [...plain].slice(0, this.env.snippet).join(''),
          status: m.status ?? null,
          role: m.role ?? null,
          archived: m.archived ?? null,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt ?? null,
          targetDate: m.targetDate ?? null,
          href,
        };
      }),
    );
    const nextCursor =
      offset + limit < result.hits.length
        ? await this.encode({
            scope,
            configuration,
            mode: result.mode,
            anchor,
            offset: offset + limit,
            expires: cursor?.expires ?? anchor + this.env.cursorMs,
          })
        : null;
    return {
      data,
      page: { nextCursor },
      retrieval: {
        mode: result.mode,
        status:
          !result.degradedReason ||
          [
            'EMBEDDINGS_DISABLED',
            'NO_ELIGIBLE_SEMANTIC_SOURCES',
            'NO_ELIGIBLE_MEMORIES',
          ].includes(result.degradedReason)
            ? 'COMPLETED'
            : 'DEGRADED',
      },
      notice: result.bounded
        ? 'Showing top matches. Refine your search for more specific results.'
        : null,
    };
  }
}

export function journalSnippet(plain: string, query: string, limit: number) {
  const tokens = new Set(
    (query.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).map((t) =>
      t.normalize('NFKC').toLowerCase(),
    ),
  );
  const match = [...plain.matchAll(/[\p{L}\p{N}\p{M}]+/gu)].find((m) =>
    tokens.has(m[0].normalize('NFKC').toLowerCase()),
  );
  const points = [...plain],
    anchor = match ? [...plain.slice(0, match.index)].length : 0;
  const start = Math.max(
    0,
    Math.min(anchor - Math.floor(limit / 3), points.length - limit),
  );
  return points.slice(start, start + limit).join('');
}
