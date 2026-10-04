'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TodayResponse } from '@aevum/shared';
import { json, mutate, ApiError } from '../lib/chat-api';
export function Today() {
  const [data, setData] = useState<TodayResponse | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  const key = useRef<string | null>(null),
    router = useRouter();
  useEffect(() => {
    const c = new AbortController();
    void json<TodayResponse>('/today', c.signal)
      .then((d) => {
        if (!c.signal.aborted) {
          setData(d);
          setError('');
        }
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(
            e instanceof ApiError ? e.message : 'Today could not be loaded.',
          );
      });
    return () => c.abort();
  }, [reload]);
  async function capture() {
    setBusy(true);
    setError('');
    try {
      key.current ??= crypto.randomUUID();
      const c = (await (
        await mutate(
          '/conversations',
          'POST',
          {},
          { 'Idempotency-Key': key.current },
        )
      ).json()) as { id: string };
      router.push('/?conversation=' + c.id);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : 'Chat could not be opened. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="knowledge-main">
      <header>
        <h1>Today</h1>
        {data && (
          <p>
            {data.localDate} · {data.timezone}
          </p>
        )}
      </header>
      {error && (
        <div role="alert">
          {error}{' '}
          <button onClick={() => setReload((n) => n + 1)}>Reload</button>
        </div>
      )}
      {!data && !error && <p role="status">Loading Today…</p>}
      <section className="quick-capture">
        <h2>Quick Capture</h2>
        <p>Start a conversation to capture what is on your mind.</p>
        <button disabled={busy} onClick={() => void capture()}>
          {busy ? 'Opening Chat…' : 'Start a new Chat'}
        </button>
        <p>
          <Link href="/journal?new=1">Write in Journal</Link>
        </p>
      </section>
      {data && (
        <div className="today-grid">
          <section>
            <h2>Recent Journal</h2>
            {!data.recentJournal?.length && <p>No Journal entries yet.</p>}
            {data.recentJournal?.map((j) => (
              <article key={j.id} className="knowledge-card">
                <time dateTime={j.entryDate}>{j.entryDate}</time>
                <h3>
                  <Link href={j.href}>{j.title ?? 'Untitled entry'}</Link>
                </h3>
                <p>{j.preview}</p>
              </article>
            ))}
            <Link href="/journal">View Journal</Link>
          </section>
          <section>
            <h2>Active Goals</h2>
            {!data.goals.length && <p>No active Goals yet.</p>}
            {data.goals.map((g) => (
              <article key={g.id} className="knowledge-card">
                <h3>
                  <Link href={g.href}>{g.title}</Link>
                </h3>
                {g.targetDate && (
                  <p>
                    {g.targetDateLabel} · {g.targetDate}
                  </p>
                )}
              </article>
            ))}
            <Link href="/goals">View all Goals</Link>
          </section>
          <section>
            <h2>Recent Projects</h2>
            {!data.projects.length && <p>No active or paused Projects yet.</p>}
            {data.projects.map((p) => (
              <article key={p.id} className="knowledge-card">
                <p className="surface-label">{p.status}</p>
                <h3>
                  <Link href={p.href}>{p.title}</Link>
                </h3>
                <p>
                  Goal:{' '}
                  <Link href={'/goals?goal=' + p.goalId}>{p.goalTitle}</Link>
                </p>
              </article>
            ))}
            <Link href="/projects">View all Projects</Link>
          </section>
        </div>
      )}
    </main>
  );
}
