'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { TimelineResponse } from '@aevum/shared';
import { json, ApiError } from '../lib/chat-api';
export function Timeline() {
  const [data, setData] = useState<TimelineResponse | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true);
  const request = useRef<AbortController | null>(null);
  const load = useCallback(async (cursor?: string) => {
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    try {
      const next = await json<TimelineResponse>(
        '/timeline' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
        c.signal,
      );
      if (!c.signal.aborted) {
        setError('');
        setData((previous) =>
          cursor && previous
            ? {
                ...next,
                data: [
                  ...previous.data,
                  ...next.data.filter(
                    (n) => !previous.data.some((p) => p.key === n.key),
                  ),
                ],
              }
            : next,
        );
      }
    } catch (e) {
      if (!c.signal.aborted)
        setError(
          e instanceof ApiError ? e.message : 'Timeline could not be loaded.',
        );
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    void json<TimelineResponse>('/timeline', controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setData(next);
          setBusy(false);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(
            e instanceof ApiError ? e.message : 'Timeline could not be loaded.',
          );
          setBusy(false);
        }
      });
    return () => request.current?.abort();
  }, []);
  return (
    <main className="knowledge-main">
      <header>
        <h1>Timeline</h1>
        <p>
          Creation and the latest lifecycle state of your surviving Goals and
          Projects, and your dated Journal entries. This is not a complete
          history of changes.
        </p>
      </header>
      {error && (
        <div role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setBusy(true);
              void load();
            }}
          >
            Reload
          </button>
        </div>
      )}
      {busy && <p role="status">Loading Timeline…</p>}
      {data && !data.data.length && !busy && <p>No Timeline entries yet.</p>}
      <ol
        className="timeline-list"
        aria-label="Timeline entries"
        aria-busy={busy}
      >
        {data?.data.map((e) => (
          <li key={e.key} className="knowledge-card">
            <time
              dateTime={e.precision === 'DATE' ? e.entryDate : e.occurredAt}
            >
              {e.precision === 'DATE'
                ? e.entryDate
                : new Date(e.occurredAt).toLocaleString(undefined, {
                    timeZone: data.timezone,
                  })}
            </time>
            <h2>
              <Link href={e.href}>{e.title ?? 'Untitled entry'}</Link>
            </h2>
            <p>
              {e.kind === 'JOURNAL'
                ? 'Journal'
                : e.kind === 'GOAL'
                  ? 'Goal'
                  : 'Project'}{' '}
              ·{' '}
              {e.event === 'ENTRY'
                ? 'Journal entry'
                : e.event === 'CREATED'
                  ? 'Created'
                  : `Status set to ${e.currentStatus}`}
            </p>
            {e.event === 'CREATED' && (
              <p className="surface-label">Current status: {e.currentStatus}</p>
            )}
          </li>
        ))}
      </ol>
      {data?.page.nextCursor && (
        <button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void load(data.page.nextCursor!);
          }}
        >
          Load more entries
        </button>
      )}
    </main>
  );
}
