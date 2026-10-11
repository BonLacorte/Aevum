'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { SearchResponse, SearchKind } from '@aevum/shared';
import { ApiError, json } from '../lib/chat-api';
const statuses = {
  MEMORY: ['ACTIVE', 'ARCHIVED', 'SUPERSEDED'],
  GOAL: ['ACTIVE', 'COMPLETED', 'ABANDONED'],
  PROJECT: ['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'],
  JOURNAL: [],
  MESSAGE: ['active', 'archived'],
};
export function Search() {
  const [draft, setDraft] = useState(''),
    [submitted, setSubmitted] = useState('');
  const [kind, setKind] = useState<SearchKind | 'ALL'>('ALL'),
    [status, setStatus] = useState('all');
  const [result, setResult] = useState<SearchResponse | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [profileError, setProfileError] = useState(false);
  const [profileReload, setProfileReload] = useState(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const c = new AbortController();
    void json<{ timezone: string }>('/users/me', c.signal)
      .then((p) => {
        if (!c.signal.aborted) setTimezone(p.timezone);
        if (!c.signal.aborted) setProfileError(false);
      })
      .catch(() => {
        if (!c.signal.aborted) setProfileError(true);
      });
    return () => {
      c.abort();
      request.current?.abort();
    };
  }, [profileReload]);
  async function run(
    query: string,
    type: typeof kind,
    state: string,
    cursor?: string,
  ) {
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    setError('');
    setBusy(true);
    if (!cursor) setResult(null);
    const params = new URLSearchParams({ q: query });
    if (type !== 'ALL') {
      params.set('sourceTypes', type);
      if (state !== 'all')
        params.set(
          type === 'MEMORY'
            ? 'memoryStatuses'
            : type === 'GOAL'
              ? 'goalStatuses'
              : type === 'PROJECT'
                ? 'projectStatuses'
                : 'conversationStatus',
          state,
        );
    }
    if (cursor) params.set('cursor', cursor);
    try {
      const next = await json<SearchResponse>('/search?' + params, c.signal);
      if (!c.signal.aborted)
        setResult((previous) =>
          cursor && previous
            ? {
                ...next,
                data: [
                  ...previous.data,
                  ...next.data.filter(
                    (r) =>
                      !previous.data.some(
                        (p) => p.kind === r.kind && p.id === r.id,
                      ),
                  ),
                ],
              }
            : next,
        );
    } catch (e) {
      if (!c.signal.aborted)
        setError(
          e instanceof ApiError
            ? e.message
            : 'Search is temporarily unavailable. Try again.',
        );
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(draft);
    void run(draft, kind, status);
  }
  return (
    <main className="knowledge-main">
      {profileError && (
        <p role="alert">
          Your timezone could not be loaded. Dates currently use UTC.{' '}
          <button type="button" onClick={() => setProfileReload((v) => v + 1)}>
            Retry profile
          </button>
        </p>
      )}
      <header>
        <h1>Search</h1>
        <p>
          Find your Memories, Goals, Projects, Journal entries and conversation
          messages.
        </p>
      </header>
      <form onSubmit={submit} className="search-form">
        <label htmlFor="search-query">Search your context</label>
        <div className="search-entry">
          <input
            id="search-query"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={2000}
            autoComplete="off"
          />
          <button disabled={busy || !draft.trim()}>Search</button>
        </div>
        <div className="search-filters">
          <label>
            Result type
            <select
              value={kind}
              onChange={(e) => {
                const type = e.target.value as typeof kind;
                setKind(type);
                setStatus('all');
                if (submitted.trim()) void run(submitted, type, 'all');
              }}
            >
              <option value="ALL">All types</option>
              {Object.keys(statuses).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          {kind !== 'ALL' && kind !== 'JOURNAL' && (
            <label>
              {kind === 'MESSAGE' ? 'Conversation state' : 'Status'}
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  if (submitted.trim())
                    void run(submitted, kind, e.target.value);
                }}
              >
                <option value="all">All states</option>
                {statuses[kind].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Searching…</p>}
      {result?.retrieval.status === 'DEGRADED' && (
        <p role="status">
          Semantic search is unavailable. Showing text matches.
        </p>
      )}
      {result?.notice && <p className="surface-note">{result.notice}</p>}
      {result && !result.data.length && !busy && (
        <p>No matching results. Try different words or filters.</p>
      )}
      <section
        aria-label="Search results"
        aria-busy={busy}
        className="knowledge-list"
      >
        {result?.data.map((r) => (
          <article key={r.kind + ':' + r.id} className="knowledge-card">
            <p className="surface-label">
              {r.kind}
              {r.status ? ' · ' + r.status : ''}
              {r.role ? ' · ' + r.role : ''}
              {r.archived ? ' · Archived conversation' : ''}
            </p>
            <h2>
              <Link href={r.href}>{r.title ?? 'Untitled Journal entry'}</Link>
            </h2>
            <p>
              {r.entryDate}
              {r.tags?.length ? ` · ${r.tags.join(', ')}` : ''}
            </p>
            <p className="search-snippet">{r.snippet}</p>
            {r.targetDate && <p>Target date: {r.targetDate}</p>}
            <time dateTime={r.updatedAt ?? r.createdAt}>
              {new Date(r.updatedAt ?? r.createdAt).toLocaleString(undefined, {
                timeZone: timezone,
              })}
            </time>
          </article>
        ))}
      </section>
      {result?.page.nextCursor && (
        <button
          disabled={busy}
          onClick={() =>
            void run(submitted, kind, status, result.page.nextCursor!)
          }
        >
          Load more matches
        </button>
      )}
    </main>
  );
}
