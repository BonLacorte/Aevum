'use client';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  MemoryView,
  MemoryVersionView,
  MemoryType,
  ProvenanceView,
  Page,
} from '@aevum/shared';
import { ApiError, json, mutate } from '../lib/chat-api';
import { Account } from './account';
import { Markdown } from './markdown';
import { locateSource } from '../lib/locate-source';
const types: MemoryType[] = [
  'FACT',
  'PREFERENCE',
  'LEARNING',
  'DECISION',
  'EXPERIENCE',
  'INTENTION',
];
export function Memories() {
  const [signedIn, setSignedIn] = useState(true),
    [loading, setLoading] = useState(true),
    [rows, setRows] = useState<MemoryView[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [filter, setFilter] = useState('active'),
    [typeFilter, setTypeFilter] = useState(''),
    [selected, setSelected] = useState<MemoryView | null>(null),
    [history, setHistory] = useState<MemoryVersionView[]>([]),
    [historyCursor, setHistoryCursor] = useState<string | null>(null),
    [notice, setNotice] = useState(''),
    [editing, setEditing] = useState<'add' | 'correct' | null>(null),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false);
  const [content, setContent] = useState(''),
    [type, setType] = useState<MemoryType>('FACT'),
    [from, setFrom] = useState(''),
    [until, setUntil] = useState(''),
    [importance, setImportance] = useState('');
  const mutation = useRef<{ fingerprint: string; key: string } | null>(null),
    dialog = useRef<HTMLDialogElement>(null),
    requestEpoch = useRef(0);
  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      setSignedIn(false);
      setRows([]);
      setSelected(null);
      setHistory([]);
    } else setNotice(e instanceof Error ? e.message : 'The request failed.');
  }, []);
  const load = useCallback(
    async (next?: string, signal?: AbortSignal) => {
      const result = await json<Page<MemoryView>>(
        `/memories?status=${filter}${typeFilter ? `&type=${typeFilter}` : ''}${next ? `&cursor=${encodeURIComponent(next)}` : ''}`,
        signal,
      );
      if (signal?.aborted) return;
      setRows((old) =>
        next
          ? [
              ...old,
              ...result.data.filter((m) => !old.some((p) => p.id === m.id)),
            ]
          : result.data,
      );
      setCursor(result.page.nextCursor);
    },
    [filter, typeFilter],
  );
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => load(undefined, controller.signal))
      .catch((e) => {
        if (!controller.signal.aborted) fail(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load, fail]);
  useEffect(() => {
    if (confirm) dialog.current?.showModal();
  }, [confirm]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('memory'),
      version = params.get('version');
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    const controller = new AbortController();
    const epoch = ++requestEpoch.current;
    void (async () => {
      const m = await json<MemoryView>(`/memories/${id}`, controller.signal);
      const h =
        version && /^[0-9a-f-]{36}$/i.test(version)
          ? await locateSource<MemoryVersionView>(
              `/memories/${id}/versions`,
              version,
              controller.signal,
            )
          : await json<Page<MemoryVersionView>>(
              `/memories/${id}/versions`,
              controller.signal,
            );
      if (controller.signal.aborted || epoch !== requestEpoch.current) return;
      setSelected(m);
      setImportance(String(m.userImportance ?? ''));
      setHistory(h.data);
      setHistoryCursor(h.page.nextCursor);
      if (version && !h.data.some((v) => v.id === version))
        setNotice(
          h.page.nextCursor
            ? 'Version not found in the first 2,000 versions. Load more history to continue.'
            : 'This historical version is no longer available.',
        );
    })().catch((e) => {
      if (!controller.signal.aborted) fail(e);
    });
    return () => controller.abort();
  }, [fail]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('memory') !== selected?.id) return;
    const version = params.get('version');
    if (version && history.some((v) => v.id === version))
      document.getElementById(`version-${version}`)?.focus();
  }, [history, selected?.id]);
  async function select(id: string) {
    const epoch = ++requestEpoch.current;
    setNotice('');
    setEditing(null);
    try {
      const [m, h] = await Promise.all([
        json<MemoryView>(`/memories/${id}`),
        json<Page<MemoryVersionView>>(`/memories/${id}/versions`),
      ]);
      if (epoch !== requestEpoch.current) return;
      setSelected(m);
      setImportance(String(m.userImportance ?? ''));
      setHistory(h.data);
      setHistoryCursor(h.page.nextCursor);
    } catch (e) {
      fail(e);
    }
  }
  async function moreHistory() {
    if (!selected || !historyCursor) return;
    try {
      const h = await json<Page<MemoryVersionView>>(
        `/memories/${selected.id}/versions?cursor=${encodeURIComponent(historyCursor)}`,
      );
      setHistory((old) => [...old, ...h.data]);
      setHistoryCursor(h.page.nextCursor);
    } catch (e) {
      fail(e);
    }
  }
  function edit(mode: 'add' | 'correct') {
    setEditing(mode);
    setNotice('');
    setContent(mode === 'correct' ? selected!.activeVersion.content : '');
    setType(mode === 'correct' ? selected!.activeVersion.type : 'FACT');
    setFrom(
      mode === 'correct' ? (selected!.activeVersion.validFrom ?? '') : '',
    );
    setUntil(
      mode === 'correct' ? (selected!.activeVersion.validUntil ?? '') : '',
    );
    if (mode === 'add') setImportance('');
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setNotice('');
    const path =
      editing === 'add' ? '/memories' : `/memories/${selected!.id}/corrections`;
    const body = {
      type,
      content,
      validFrom: from || null,
      validUntil: until || null,
      ...(editing === 'add'
        ? { userImportance: importance ? Number(importance) : null }
        : {}),
    };
    const fingerprint = JSON.stringify({
      path,
      body,
      version: editing === 'correct' ? selected?.version : null,
    });
    if (mutation.current?.fingerprint !== fingerprint)
      mutation.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const response = await mutate(path, 'POST', body, {
        'Idempotency-Key': mutation.current.key,
        ...(editing === 'correct'
          ? { 'X-Resource-Version': String(selected!.version) }
          : {}),
      });
      const m = (await response.json()) as MemoryView;
      mutation.current = null;
      setEditing(null);
      await select(m.id);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function patch(body: object) {
    if (!selected) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await mutate(`/memories/${selected.id}`, 'PATCH', body, {
        'X-Resource-Version': String(selected.version),
      });
      setSelected((await response.json()) as MemoryView);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!selected) return;
    setBusy(true);
    try {
      await mutate(`/memories/${selected.id}`, 'DELETE', undefined, {
        'X-Resource-Version': String(selected.version),
      });
      setSelected(null);
      setHistory([]);
      setConfirm(false);
      await load();
    } catch (e) {
      fail(e);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }
  if (!signedIn)
    return (
      <>
        <Link href="/">Back to Chat</Link>
        <Account />
      </>
    );
  return (
    <>
      <header className="memory-heading">
        <div>
          <p className="eyebrow">Aevum</p>
          <h1>Memories</h1>
          <p>What you’ve shared, with the history and sources behind it.</p>
        </div>
        <nav>
          <Link href="/goals">Goals</Link> ·{' '}
          <Link href="/projects">Projects</Link> · <Link href="/">Chat</Link> ·{' '}
          <Link href="/account">Account</Link>
        </nav>
      </header>
      <div className="memory-layout">
        <section className="memory-list" aria-label="Memories list">
          <button onClick={() => edit('add')}>Add Memory</button>
          <label>
            Status
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="superseded">Superseded</option>
              <option value="all">All</option>
            </select>
          </label>
          <label>
            Type
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="">All types</option>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <button className="secondary" onClick={() => void load().catch(fail)}>
            Refresh Memories
          </button>
          {loading ? (
            <p role="status">Loading Memories…</p>
          ) : !rows.length ? (
            <p>No Memories in this view.</p>
          ) : (
            <ul>
              {rows.map((m) => (
                <li key={m.id}>
                  <button
                    className="memory-item"
                    aria-pressed={selected?.id === m.id}
                    onClick={() => void select(m.id)}
                  >
                    <small>
                      {m.activeVersion.type} · {m.status.toLowerCase()}
                    </small>
                    <span>{m.activeVersion.content}</span>
                    <small>Importance {m.effectiveImportance}/5</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {cursor && (
            <button
              className="secondary"
              onClick={() => void load(cursor).catch(fail)}
            >
              Load more Memories
            </button>
          )}
        </section>
        <section className="memory-detail" aria-label="Memory detail">
          {editing ? (
            <form onSubmit={(e) => void save(e)}>
              <h2>{editing === 'add' ? 'Add Memory' : 'Correct Memory'}</h2>
              <label>
                Memory type
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as MemoryType)}
                >
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Memory content
                <textarea
                  rows={6}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
              </label>
              <div className="memory-dates">
                <label>
                  Valid from
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Valid through (inclusive)
                  <input
                    type="date"
                    value={until}
                    onChange={(e) => setUntil(e.target.value)}
                  />
                </label>
              </div>
              <p className="muted">
                Leave dates blank when they are unknown. Corrections preserve
                earlier supported history.
              </p>
              {editing === 'add' && (
                <Importance value={importance} set={setImportance} />
              )}
              <div className="actions">
                <button disabled={busy || !content.trim()}>Save Memory</button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : selected ? (
            <>
              <div className="memory-title">
                <h2>{selected.activeVersion.type}</h2>
                <span>{selected.status.toLowerCase()}</span>
              </div>
              <Markdown>{selected.activeVersion.content}</Markdown>
              <p>
                {selected.activeVersion.authorKind === 'AI_EXTRACTION'
                  ? 'Extracted from your writing'
                  : selected.activeVersion.authorKind === 'USER_CREATED'
                    ? 'Added by you'
                    : 'Corrected by you'}{' '}
                · Version {selected.activeVersion.version}
              </p>
              {(selected.activeVersion.validFrom ||
                selected.activeVersion.validUntil) && (
                <p>
                  Valid{' '}
                  {selected.activeVersion.validFrom ??
                    'from an unspecified date'}{' '}
                  through{' '}
                  {selected.activeVersion.validUntil ?? 'an unspecified date'}.
                </p>
              )}
              {selected.supersededByMemoryId && (
                <button
                  className="text-button"
                  onClick={() => void select(selected.supersededByMemoryId!)}
                >
                  View subsequent Memory
                </button>
              )}
              <div className="actions">
                <button onClick={() => edit('correct')} disabled={busy}>
                  Correct Memory
                </button>
                {selected.status !== 'SUPERSEDED' && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      void patch({ archived: selected.status !== 'ARCHIVED' })
                    }
                  >
                    {selected.status === 'ARCHIVED'
                      ? 'Restore Memory'
                      : 'Archive Memory'}
                  </button>
                )}
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => setConfirm(true)}
                >
                  Delete Memory
                </button>
                <button
                  className="secondary"
                  onClick={() => void select(selected.id)}
                >
                  Reload Memory
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void patch({
                    userImportance: importance ? Number(importance) : null,
                  });
                }}
              >
                <Importance value={importance} set={setImportance} />
                <button disabled={busy}>Save importance</button>
                <p>Effective importance: {selected.effectiveImportance}/5</p>
              </form>
              <h3>Version history</h3>
              <p className="muted">
                Source deletion can remove unsupported history. Version numbers
                are never reused.
              </p>
              {history.map((v) => (
                <article
                  className="memory-history"
                  key={v.id}
                  id={`version-${v.id}`}
                  tabIndex={-1}
                >
                  <h4>
                    Version {v.version} · {v.type}
                  </h4>
                  <Markdown>{v.content}</Markdown>
                  <p>
                    {v.authorKind === 'AI_EXTRACTION'
                      ? 'AI extraction'
                      : v.authorKind === 'USER_CREATED'
                        ? 'User creation'
                        : 'User correction'}{' '}
                    · Importance {v.aiImportance}/5
                  </p>
                  {v.authorKind === 'AI_EXTRACTION' && (
                    <p>
                      Source faithfulness: {Math.round(v.confidence * 100)}%
                    </p>
                  )}
                  {(v.validFrom || v.validUntil) && (
                    <p>
                      {v.validFrom ?? 'Unknown start'} —{' '}
                      {v.validUntil ?? 'Unknown end'}
                    </p>
                  )}
                  <Provenance
                    key={v.id}
                    memoryId={selected.id}
                    versionId={v.id}
                    onError={fail}
                  />
                </article>
              ))}
              {historyCursor && (
                <button
                  className="secondary"
                  onClick={() => void moreHistory()}
                >
                  Load older versions
                </button>
              )}
            </>
          ) : (
            <p>
              Select a Memory to view its current representation and history.
            </p>
          )}
          {notice && <p role="alert">{notice}</p>}
        </section>
      </div>
      {confirm && (
        <dialog
          ref={dialog}
          className="delete-confirmation"
          aria-label="Delete Memory permanently"
          onCancel={() => setConfirm(false)}
        >
          <h2>Permanently delete this Memory?</h2>
          <p>
            Its versions and provenance will be removed. This cannot be undone.
          </p>
          <div className="actions">
            <button
              className="secondary"
              autoFocus
              onClick={() => setConfirm(false)}
            >
              Keep Memory
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() => void remove()}
            >
              Delete permanently
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
function Importance({
  value,
  set,
}: {
  value: string;
  set: (s: string) => void;
}) {
  return (
    <label>
      Your importance override
      <select value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Use recorded importance</option>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
function Provenance({
  memoryId,
  versionId,
  onError,
}: {
  memoryId: string;
  versionId: string;
  onError: (e: unknown) => void;
}) {
  const [sources, setSources] = useState<ProvenanceView[] | null>(null),
    [cursor, setCursor] = useState<string | null>(null);
  async function load(next?: string) {
    try {
      const p = await json<Page<ProvenanceView>>(
        `/memories/${memoryId}/versions/${versionId}/provenance${next ? `?cursor=${encodeURIComponent(next)}` : ''}`,
      );
      setSources((old) => (next ? [...(old ?? []), ...p.data] : p.data));
      setCursor(p.page.nextCursor);
    } catch (e) {
      onError(e);
    }
  }
  return (
    <div>
      <button className="text-button" onClick={() => void load()}>
        View provenance
      </button>
      {sources && (
        <ul>
          {sources.map((p) => (
            <li key={p.id}>
              {p.originKind === 'USER_MESSAGE' ? (
                <>
                  <span>User Message</span>
                  {p.sourceExcerpt && (
                    <blockquote>{p.sourceExcerpt}</blockquote>
                  )}
                  {p.conversationId && (
                    <Link
                      href={`/?conversation=${p.conversationId}&message=${p.messageId}`}
                    >
                      Open source conversation
                    </Link>
                  )}
                  {p.originalTemporalExpression && (
                    <p>
                      “{p.originalTemporalExpression}”
                      {p.resolvedTemporalValue
                        ? ` → ${p.resolvedTemporalValue}`
                        : ''}
                    </p>
                  )}
                </>
              ) : p.originKind === 'USER_JOURNAL' ? (
                <>
                  <span>Saved Journal version</span>
                  {p.sourceExcerpt && (
                    <blockquote>{p.sourceExcerpt}</blockquote>
                  )}
                  <Link
                    href={`/journal?entry=${p.journalEntryId}&version=${p.journalEntryVersionId}`}
                  >
                    Open source Journal version
                  </Link>
                </>
              ) : p.originKind === 'USER_CREATED' ? (
                'Explicitly added by you'
              ) : (
                'Explicitly corrected by you'
              )}
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button className="text-button" onClick={() => void load(cursor)}>
          More provenance
        </button>
      )}
    </div>
  );
}
