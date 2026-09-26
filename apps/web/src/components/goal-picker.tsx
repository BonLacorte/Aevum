'use client';
import { useEffect, useState } from 'react';
import type { GoalView, Page } from '@aevum/shared';
import { json } from '../lib/chat-api';
export function GoalPicker({
  value,
  onChange,
  disabled = false,
  optional = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  optional?: boolean;
}) {
  const [rows, setRows] = useState<GoalView[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [error, setError] = useState('');
  async function load(next?: string, signal?: AbortSignal) {
    const page = await json<Page<GoalView>>(
      '/goals?status=all' + (next ? '&cursor=' + encodeURIComponent(next) : ''),
      signal,
    );
    if (signal?.aborted) return;
    setRows((old) =>
      next
        ? [...old, ...page.data.filter((g) => !old.some((x) => x.id === g.id))]
        : page.data,
    );
    setCursor(page.page.nextCursor);
    setError('');
  }
  useEffect(() => {
    const c = new AbortController();
    void Promise.resolve()
      .then(() => load(undefined, c.signal))
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (!value) return;
    const c = new AbortController();
    void json<GoalView>('/goals/' + value, c.signal)
      .then((g) => {
        if (!c.signal.aborted)
          setRows((old) =>
            old.some((x) => x.id === g.id) ? old : [g, ...old],
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [value]);
  return (
    <div className="goal-picker">
      <label>
        Goal
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          required={!optional}
        >
          <option value="">{optional ? 'All Goals' : 'Choose a Goal'}</option>
          {rows.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title} ({g.status.toLowerCase()})
            </option>
          ))}
        </select>
      </label>
      {cursor && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void load(cursor).catch((e) => setError(e.message))}
        >
          Load more Goals
        </button>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => void load().catch((e) => setError(e.message))}
          >
            Retry Goals
          </button>
        </p>
      )}
    </div>
  );
}
