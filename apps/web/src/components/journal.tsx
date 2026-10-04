'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  journalTags,
  type JournalView,
  type JournalSummary,
  type JournalHistory,
  type JournalSnapshot,
  type Page,
} from '@aevum/shared';
import { ApiError, json, mutate } from '../lib/chat-api';
import { Markdown } from './markdown';
import { Account } from './account';
import { MemoryProcessing } from './memory-processing';
type Draft = { title: string; body: string; entryDate: string; tags: string };
const blank: Draft = { title: '', body: '', entryDate: '', tags: '' };
export function Journal() {
  const [rows, setRows] = useState<JournalSummary[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [selected, setSelected] = useState<JournalView | null>(null);
  const [versions, setVersions] = useState<JournalHistory[]>([]),
    [historyCursor, setHistoryCursor] = useState<string | null>(null),
    [historical, setHistorical] = useState<JournalSnapshot | null>(null);
  const [editing, setEditing] = useState<'create' | 'edit' | null>(null),
    [draft, setDraft] = useState<Draft>(blank),
    [initial, setInitial] = useState<Draft>(blank);
  const [filters, setFilters] = useState({ from: '', to: '', tag: '' }),
    [applied, setApplied] = useState({ from: '', to: '', tag: '' });
  const [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [signedIn, setSignedIn] = useState(true),
    [confirming, setConfirming] = useState(false),
    [stale, setStale] = useState(false),
    [timezone, setTimezone] = useState('UTC');
  const epoch = useRef(0),
    listEpoch = useRef(0),
    alive = useRef(true),
    key = useRef<{ fingerprint: string; key: string } | null>(null),
    dialog = useRef<HTMLDialogElement>(null),
    cancel = useRef<HTMLButtonElement>(null);
  const dirty = !!editing && JSON.stringify(draft) !== JSON.stringify(initial);
  const report = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      setSignedIn(false);
      setSelected(null);
      setRows([]);
      setEditing(null);
      setDraft(blank);
      epoch.current++;
      listEpoch.current++;
    } else {
      setNotice(e instanceof Error ? e.message : 'The request failed.');
      if (e instanceof ApiError && e.code === 'STALE_VERSION') setStale(true);
    }
  }, []);
  const list = useCallback(
    async (next?: string, signal?: AbortSignal) => {
      const ticket = ++listEpoch.current,
        q = new URLSearchParams();
      if (applied.from) q.set('dateFrom', applied.from);
      if (applied.to) q.set('dateTo', applied.to);
      for (const tag of applied.tag.split('\n').filter((t) => t.trim()))
        q.append('tag', tag);
      if (next) q.set('cursor', next);
      const r = await json<Page<JournalSummary>>(
        '/journal-entries?' + q,
        signal,
      );
      if (!alive.current || signal?.aborted || ticket !== listEpoch.current)
        return;
      setRows((old) =>
        next
          ? [...old, ...r.data.filter((x) => !old.some((o) => o.id === x.id))]
          : r.data,
      );
      setCursor(r.page.nextCursor);
    },
    [applied],
  );
  const select = useCallback(async (id: string, versionId?: string) => {
    const ticket = ++epoch.current;
    setSelected(null);
    setEditing(null);
    setHistorical(null);
    setVersions([]);
    setHistoryCursor(null);
    setNotice('');
    setStale(false);
    const e = await json<JournalView>('/journal-entries/' + id);
    if (!alive.current || ticket !== epoch.current) return;
    setSelected(e);
    if (versionId) {
      const v = await json<JournalSnapshot>(
        `/journal-entries/${id}/versions/${versionId}`,
      );
      if (alive.current && ticket === epoch.current) setHistorical(v);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    const c = new AbortController();
    void json<{ timezone: string }>('/users/me', c.signal)
      .then((p) => {
        if (!c.signal.aborted) setTimezone(p.timezone);
      })
      .catch((e) => {
        if (!c.signal.aborted) report(e);
      });
    const q = new URLSearchParams(window.location.search);
    if (q.get('new') === '1' && !q.get('entry'))
      void Promise.resolve().then(() => {
        if (!c.signal.aborted) setEditing('create');
      });
    if (q.get('entry'))
      void Promise.resolve()
        .then(() => {
          if (!c.signal.aborted)
            return select(q.get('entry')!, q.get('version') ?? undefined);
        })
        .catch(report);
    return () => {
      alive.current = false;
      c.abort();
    };
  }, [report, select]);
  useEffect(() => {
    const c = new AbortController();
    void Promise.resolve()
      .then(() => {
        if (!c.signal.aborted) setLoading(true);
        return list(undefined, c.signal);
      })
      .catch((e) => {
        if (!c.signal.aborted) report(e);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [list, report]);
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest('a[href]');
      if (a && !window.confirm('Discard your unsaved Journal changes?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', click, true);
    };
  }, [dirty]);
  useEffect(() => {
    if (confirming) {
      dialog.current?.showModal();
      cancel.current?.focus();
    } else dialog.current?.close();
  }, [confirming]);
  const leave = () =>
    !dirty || window.confirm('Discard your unsaved Journal changes?');
  function edit(create = false) {
    if (!leave()) return;
    epoch.current++;
    const v = selected?.currentVersion;
    const next = create
      ? blank
      : {
          title: v?.title ?? '',
          body: v?.body ?? '',
          entryDate: v?.entryDate ?? '',
          tags: v?.tags.join('\n') ?? '',
        };
    setDraft(next);
    setInitial(next);
    setEditing(create ? 'create' : 'edit');
    setNotice('');
    setStale(false);
    setHistorical(null);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const tags = journalTags(
        draft.tags.split('\n').filter((t) => t.trim()),
      ).tags;
      const body = {
        title: draft.title,
        body: draft.body,
        ...(draft.entryDate ? { entryDate: draft.entryDate } : {}),
        tags,
      };
      const fingerprint = JSON.stringify(body);
      if (key.current?.fingerprint !== fingerprint)
        key.current = { fingerprint, key: crypto.randomUUID() };
      const r = await mutate(
        editing === 'create'
          ? '/journal-entries'
          : `/journal-entries/${selected!.id}`,
        editing === 'create' ? 'POST' : 'PATCH',
        body,
        editing === 'create'
          ? { 'Idempotency-Key': key.current.key }
          : { 'X-Resource-Version': String(selected!.version) },
      );
      const entry = (await r.json()) as JournalView;
      if (!alive.current) return;
      setSelected(entry);
      setEditing(null);
      setDraft(blank);
      setInitial(blank);
      setVersions([]);
      setHistoryCursor(null);
      setStale(false);
      key.current = null;
      setNotice('Journal saved. Memory processing runs separately.');
      await list();
    } catch (e) {
      report(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function loadHistory(next?: string) {
    if (!selected) return;
    const ticket = epoch.current;
    try {
      const p = await json<Page<JournalHistory>>(
        `/journal-entries/${selected.id}/versions${next ? '?cursor=' + encodeURIComponent(next) : ''}`,
      );
      if (!alive.current || ticket !== epoch.current) return;
      setVersions((old) => (next ? [...old, ...p.data] : p.data));
      setHistoryCursor(p.page.nextCursor);
    } catch (e) {
      report(e);
    }
  }
  async function inspect(id: string) {
    if (!selected) return;
    const ticket = epoch.current;
    try {
      const v = await json<JournalSnapshot>(
        `/journal-entries/${selected.id}/versions/${id}`,
      );
      if (alive.current && ticket === epoch.current) setHistorical(v);
    } catch (e) {
      report(e);
    }
  }
  async function remove() {
    if (!selected) return;
    setBusy(true);
    try {
      await mutate(`/journal-entries/${selected.id}`, 'DELETE', undefined, {
        'X-Resource-Version': String(selected.version),
      });
      setConfirming(false);
      setSelected(null);
      setVersions([]);
      setHistorical(null);
      epoch.current++;
      await list();
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  const stamp = (v: string) =>
    new Intl.DateTimeFormat(undefined, {
      timeZone: timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(v));
  if (!signedIn) return <Account />;
  return (
    <section className="journal">
      <header>
        <p className="eyebrow">A space to reflect</p>
        <h1>Journal</h1>
        <p>Save what you want to remember, in your own words.</p>
        <button disabled={busy} onClick={() => edit(true)}>
          New entry
        </button>
      </header>
      {notice && <p role="status">{notice}</p>}
      <div className="journal-layout">
        <aside>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setApplied({ ...filters });
            }}
          >
            <label>
              From
              <input
                type="date"
                value={filters.from}
                onChange={(e) =>
                  setFilters({ ...filters, from: e.target.value })
                }
              />
            </label>
            <label>
              Through
              <input
                type="date"
                value={filters.to}
                onChange={(e) => setFilters({ ...filters, to: e.target.value })}
              />
            </label>
            <label>
              Tags to match (all, one per line)
              <textarea
                rows={2}
                value={filters.tag}
                onChange={(e) =>
                  setFilters({ ...filters, tag: e.target.value })
                }
              />
            </label>
            <button>Apply filters</button>
          </form>
          {loading ? (
            <p>Loading Journal…</p>
          ) : !rows.length ? (
            <p>No entries for these filters.</p>
          ) : (
            <ul className="journal-list">
              {rows.map((r) => (
                <li key={r.id}>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (leave()) void select(r.id).catch(report);
                    }}
                  >
                    <strong>
                      {r.currentVersion.title ?? 'Untitled entry'}
                    </strong>
                    <time>{r.currentVersion.entryDate}</time>
                    <span>{r.currentVersion.tags.join(' · ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button disabled={busy} onClick={() => void list().catch(report)}>
            Refresh list
          </button>
          {cursor && (
            <button onClick={() => void list(cursor).catch(report)}>
              More entries
            </button>
          )}
        </aside>
        <div className="journal-content">
          {editing ? (
            <form onSubmit={(e) => void save(e)}>
              <h2>{editing === 'create' ? 'New entry' : 'Edit entry'}</h2>
              <label>
                Title (optional)
                <input
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                />
              </label>
              <label>
                Entry date
                <input
                  type="date"
                  value={draft.entryDate}
                  required={editing === 'edit'}
                  onChange={(e) =>
                    setDraft({ ...draft, entryDate: e.target.value })
                  }
                />
              </label>
              {editing === 'create' && !draft.entryDate && (
                <p>Defaults to today in your profile timezone when saved.</p>
              )}
              <label>
                Body
                <textarea
                  required
                  rows={14}
                  value={draft.body}
                  onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                />
              </label>
              <p>
                Markdown supported. {[...draft.body].length.toLocaleString()} /
                20,000 characters
              </p>
              <label>
                Tags (one per line, up to 20)
                <textarea
                  rows={3}
                  value={draft.tags}
                  onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
                />
              </label>
              <div className="journal-actions">
                <button disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (leave()) {
                      setEditing(null);
                      setDraft(blank);
                    }
                  }}
                >
                  Cancel
                </button>
                {stale && selected && (
                  <button
                    type="button"
                    onClick={() => {
                      if (leave()) void select(selected.id).catch(report);
                    }}
                  >
                    Discard draft and reload
                  </button>
                )}
              </div>
            </form>
          ) : selected ? (
            <article>
              <h2>{selected.currentVersion.title ?? 'Untitled entry'}</h2>
              <time>{selected.currentVersion.entryDate}</time>
              <p>{selected.currentVersion.tags.join(' · ')}</p>
              <Markdown>{selected.currentVersion.body}</Markdown>
              <p>
                Saved {stamp(selected.currentVersion.createdAt)} · Version{' '}
                {selected.currentVersion.ordinal}
              </p>
              <div className="journal-actions">
                <button onClick={() => edit()}>Edit</button>
                <button onClick={() => setConfirming(true)}>
                  Delete permanently
                </button>
                <button onClick={() => void loadHistory()}>
                  Version history
                </button>
                <button onClick={() => void select(selected.id).catch(report)}>
                  Reload entry
                </button>
              </div>
              {selected.processing && (
                <MemoryProcessing
                  key={`${selected.id}:${selected.currentVersion.id}`}
                  messageId={selected.id}
                  initial={selected.processing}
                  basePath={`/journal-entries/${selected.id}/memory-processing`}
                  retryPath={`/journal-entries/${selected.id}/versions/${selected.currentVersion.id}/memory-processing/retry`}
                  onError={report}
                />
              )}
              {versions.length > 0 && (
                <section aria-label="Saved versions">
                  <h3>Saved versions</h3>
                  <ul>
                    {versions.map((v) => (
                      <li key={v.id}>
                        <button onClick={() => void inspect(v.id)}>
                          Version {v.ordinal} · {stamp(v.createdAt)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {historyCursor && (
                    <button onClick={() => void loadHistory(historyCursor)}>
                      More versions
                    </button>
                  )}
                </section>
              )}
              {historical && (
                <section
                  className="journal-history"
                  aria-label="Historical snapshot"
                >
                  <h3>Saved version {historical.ordinal}</h3>
                  <p>
                    {historical.entryDate} ·{' '}
                    {historical.title ?? 'Untitled entry'}
                  </p>
                  <p>{historical.tags.join(' · ')}</p>
                  <Markdown>{historical.body}</Markdown>
                  <p>Read-only saved snapshot</p>
                  <button onClick={() => setHistorical(null)}>
                    Close snapshot
                  </button>
                </section>
              )}
            </article>
          ) : (
            <p>Choose an entry or start a new one.</p>
          )}
        </div>
      </div>
      <dialog ref={dialog} onCancel={() => setConfirming(false)}>
        <h2>Delete this Journal entry permanently?</h2>
        <p>
          The entry and all its saved versions will be removed. This cannot be
          undone.
        </p>
        <div className="journal-actions">
          <button
            ref={cancel}
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            Keep entry
          </button>
          <button disabled={busy} onClick={() => void remove()}>
            Delete entry and versions
          </button>
        </div>
      </dialog>
    </section>
  );
}
