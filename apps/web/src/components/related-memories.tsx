'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MemoryView, Page, RelatedMemory } from '@aevum/shared';
import { json, mutate } from '../lib/chat-api';
import { Markdown } from './markdown';
export function RelatedMemories({
  kind,
  id,
  readOnly,
  onChange,
  onError,
}: {
  kind: 'goals' | 'projects';
  id: string;
  readOnly: boolean;
  onChange: () => void;
  onError: (e: unknown) => void;
}) {
  const [rows, setRows] = useState<RelatedMemory[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [choices, setChoices] = useState<MemoryView[] | null>(null),
    [choiceCursor, setChoiceCursor] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const load = useCallback(
    async (next?: string, signal?: AbortSignal) => {
      const p = await json<Page<RelatedMemory>>(
        '/' +
          kind +
          '/' +
          id +
          '/memories' +
          (next ? '?cursor=' + encodeURIComponent(next) : ''),
        signal,
      );
      if (!alive.current || signal?.aborted) return;
      setRows((old) =>
        next
          ? [
              ...old,
              ...p.data.filter(
                (r) => !old.some((x) => x.memory.id === r.memory.id),
              ),
            ]
          : p.data,
      );
      setCursor(p.page.nextCursor);
    },
    [kind, id],
  );
  useEffect(() => {
    alive.current = true;
    const c = new AbortController();
    void load(undefined, c.signal).catch((e) => {
      if (!c.signal.aborted) onError(e);
    });
    return () => {
      alive.current = false;
      c.abort();
    };
  }, [load, onError]);
  async function picker(next?: string) {
    try {
      const p = await json<Page<MemoryView>>(
        '/memories?status=all' +
          (next ? '&cursor=' + encodeURIComponent(next) : ''),
      );
      if (!alive.current) return;
      setChoices((old) =>
        next
          ? [
              ...(old ?? []),
              ...p.data.filter((m) => !old?.some((x) => x.id === m.id)),
            ]
          : p.data,
      );
      setChoiceCursor(p.page.nextCursor);
    } catch (e) {
      onError(e);
    }
  }
  async function change(memoryId: string, method: 'PUT' | 'DELETE') {
    setBusy(true);
    try {
      await mutate('/' + kind + '/' + id + '/memories/' + memoryId, method);
      if (!alive.current) return;
      await load();
      onChange();
    } catch (e) {
      if (alive.current) onError(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <section className="related-memories">
      <h3>Related Memories</h3>
      {!readOnly && (
        <button type="button" onClick={() => void picker()} disabled={busy}>
          Link a Memory
        </button>
      )}
      {!rows.length && <p>No related Memories.</p>}
      {rows.map((r) => (
        <article key={r.memory.id}>
          <Link href={'/memories?memory=' + r.memory.id}>
            {r.memory.activeVersion.type} · {r.memory.status.toLowerCase()}
          </Link>
          <Markdown>{r.memory.activeVersion.content}</Markdown>
          {!readOnly && (
            <button
              disabled={busy}
              onClick={() => void change(r.memory.id, 'DELETE')}
            >
              Unlink Memory
            </button>
          )}
        </article>
      ))}
      {cursor && (
        <button onClick={() => void load(cursor).catch(onError)}>
          Load more related Memories
        </button>
      )}
      {choices && !readOnly && (
        <section aria-label="Choose a Memory">
          <h4>Choose an existing Memory</h4>
          <button onClick={() => setChoices(null)}>Close Memory picker</button>
          {choices.length === 0 && (
            <p>No Memories yet. Add one on the Memories page.</p>
          )}
          {choices.map((m) => (
            <article key={m.id}>
              <p>{m.activeVersion.content}</p>
              <p>{m.status.toLowerCase()}</p>
              <button
                disabled={busy || rows.some((r) => r.memory.id === m.id)}
                onClick={() => void change(m.id, 'PUT')}
              >
                Link Memory
              </button>
            </article>
          ))}
          {choiceCursor && (
            <button onClick={() => void picker(choiceCursor)}>
              Load more Memories
            </button>
          )}
        </section>
      )}
    </section>
  );
}
