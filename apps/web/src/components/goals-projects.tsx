'use client';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type { GoalView, ProjectView, Page } from '@aevum/shared';
import { ApiError, json, mutate } from '../lib/chat-api';
import { Account } from './account';
import { Markdown } from './markdown';
import { GoalPicker } from './goal-picker';
import { RelatedMemories } from './related-memories';
type View = GoalView | ProjectView;
type Kind = 'goals' | 'projects';
export function GoalsProjects({ kind }: { kind: Kind }) {
  const project = kind === 'projects',
    label = project ? 'Project' : 'Goal',
    statuses = project
      ? ['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']
      : ['ACTIVE', 'COMPLETED', 'ABANDONED'];
  const [rows, setRows] = useState<View[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState(project ? 'active-paused' : 'active');
  const [goalFilter, setGoalFilter] = useState('');
  const [selected, setSelected] = useState<View | null>(null);
  const [editing, setEditing] = useState<'create' | 'edit' | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [goalId, setGoalId] = useState('');
  const [nextStatus, setNextStatus] = useState('ACTIVE');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [timezone, setTimezone] = useState('UTC');
  const listEpoch = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null),
    cancelDelete = useRef<HTMLButtonElement>(null),
    epoch = useRef(0),
    alive = useRef(true),
    key = useRef<{ fingerprint: string; key: string } | null>(null);
  const report = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        setSignedIn(false);
        setRows([]);
        setSelected(null);
        setEditing(null);
        setTitle('');
        setDescription('');
        setConfirm(false);
        epoch.current++;
        listEpoch.current++;
      } else setNotice(e instanceof Error ? e.message : 'The request failed.');
    },
    [setEditing, setTitle, setDescription, setConfirm],
  );
  const list = useCallback(
    async (next?: string, signal?: AbortSignal) => {
      const ticket = ++listEpoch.current;
      const q = new URLSearchParams({ status: filter });
      if (project && goalFilter) q.set('goalId', goalFilter);
      if (next) q.set('cursor', next);
      const p = await json<Page<View>>('/' + kind + '?' + q, signal);
      if (!alive.current || signal?.aborted || ticket !== listEpoch.current)
        return;
      setRows((old) =>
        next
          ? [...old, ...p.data.filter((x) => !old.some((r) => r.id === x.id))]
          : p.data,
      );
      setCursor(p.page.nextCursor);
    },
    [kind, filter, goalFilter, project],
  );
  const select = useCallback(
    async (id: string) => {
      const ticket = ++epoch.current;
      setNotice('');
      setEditing(null);
      setSelected(null);
      const row = await json<View>('/' + kind + '/' + id);
      if (!alive.current || ticket !== epoch.current) return;
      setSelected(row);
      setNextStatus(row.status);
      setGoalId('goalId' in row ? row.goalId : '');
    },
    [kind, setEditing, setGoalId, setNextStatus],
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void Promise.resolve()
      .then(() => {
        if (c.signal.aborted) return;
        setLoading(true);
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
    const c = new AbortController();
    void json<{ timezone: string }>('/users/me', c.signal)
      .then((p) => {
        if (!c.signal.aborted) setTimezone(p.timezone);
      })
      .catch((e) => {
        if (!c.signal.aborted) report(e);
      });
    const params = new URLSearchParams(window.location.search),
      id = params.get(project ? 'project' : 'goal');
    void Promise.resolve()
      .then(() => {
        if (c.signal.aborted) return;
        if (id) return select(id);
        if (project && params.get('create') === '1') {
          setGoalId(params.get('goal') ?? '');
          setEditing('create');
        }
      })
      .catch(report);
    return () => c.abort();
  }, [project, report, select]);
  useEffect(() => {
    if (confirm) {
      dialog.current?.showModal();
      cancelDelete.current?.focus();
    }
  }, [confirm]);
  function edit(mode: 'create' | 'edit') {
    epoch.current++;
    setNotice('');
    setEditing(mode);
    setTitle(mode === 'edit' ? selected!.title : '');
    setDescription(mode === 'edit' ? selected!.description : '');
    setDate(
      mode === 'edit' && selected && 'targetDate' in selected
        ? (selected.targetDate ?? '')
        : '',
    );
    setGoalId(
      mode === 'edit' && selected && 'goalId' in selected
        ? selected.goalId
        : goalFilter,
    );
  }
  async function reload() {
    const ticket = epoch.current;
    if (selected) {
      const row = await json<View>('/' + kind + '/' + selected.id);
      if (alive.current && ticket === epoch.current) {
        setSelected(row);
        setNextStatus(row.status);
        setGoalId('goalId' in row ? row.goalId : '');
        setEditing(null);
      }
    }
    await list();
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice('');
    const body = {
      title,
      description,
      ...(project ? { goalId } : { targetDate: date || null }),
    };
    const fingerprint = JSON.stringify({ kind, body });
    if (key.current?.fingerprint !== fingerprint)
      key.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const r = await mutate(
        '/' + kind + (editing === 'edit' ? '/' + selected!.id : ''),
        editing === 'edit' ? 'PATCH' : 'POST',
        body,
        editing === 'edit'
          ? { 'X-Resource-Version': String(selected!.version) }
          : { 'Idempotency-Key': key.current.key },
      );
      const row = (await r.json()) as View;
      if (!alive.current) return;
      key.current = null;
      setEditing(null);
      await select(row.id);
      await list();
    } catch (e) {
      report(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function patch(body: object) {
    if (!selected) return;
    setBusy(true);
    setNotice('');
    try {
      await mutate('/' + kind + '/' + selected.id, 'PATCH', body, {
        'X-Resource-Version': String(selected.version),
      });
      await reload();
    } catch (e) {
      report(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function remove() {
    if (!selected) return;
    setBusy(true);
    setNotice('');
    try {
      await mutate('/' + kind + '/' + selected.id, 'DELETE', undefined, {
        'X-Resource-Version': String(selected.version),
      });
      if (!alive.current) return;
      setSelected(null);
      setConfirm(false);
      await list();
    } catch (e) {
      report(e);
      setConfirm(false);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const refreshRelations = () => {
    void reload().catch(report);
  };
  if (!signedIn)
    return (
      <>
        <Link href="/">Back to Chat</Link>
        <Account />
      </>
    );
  const archived = selected?.status === 'ARCHIVED';
  const timestamp = (value: string) =>
    new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(value));
  return (
    <>
      <header className="memory-heading">
        <div>
          <p className="eyebrow">Aevum</p>
          <h1>{project ? 'Projects' : 'Goals'}</h1>
          <p>
            {project
              ? 'Work in service of your Goals.'
              : 'Outcomes and directions you choose.'}
          </p>
        </div>
        <nav>
          <Link href="/">Chat</Link> · <Link href="/memories">Memories</Link> ·{' '}
          <Link href={project ? '/goals' : '/projects'}>
            {project ? 'Goals' : 'Projects'}
          </Link>{' '}
          · <Link href="/account">Account</Link>
        </nav>
      </header>
      {notice && (
        <div role="alert" className="notice">
          {notice}{' '}
          <button onClick={() => void reload().catch(report)}>
            Reload current state
          </button>
        </div>
      )}
      <div className="memory-layout">
        <section className="memory-list" aria-label={label + ' list'}>
          <button onClick={() => edit('create')} disabled={busy}>
            Create {label}
          </button>
          <label>
            Status filter
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {project && (
                <option value="active-paused">Active and paused</option>
              )}
              {statuses.map((s) => (
                <option key={s} value={s.toLowerCase()}>
                  {s.toLowerCase()}
                </option>
              ))}
              <option value="all">All</option>
            </select>
          </label>
          {project && (
            <GoalPicker optional value={goalFilter} onChange={setGoalFilter} />
          )}
          {loading ? (
            <p>Loading…</p>
          ) : !rows.length ? (
            <p>No {kind} in this view.</p>
          ) : (
            rows.map((r) => (
              <button
                className="goal-list-item"
                disabled={busy}
                key={r.id}
                onClick={() => void select(r.id).catch(report)}
                aria-pressed={r.id === selected?.id}
              >
                <strong>{r.title}</strong>
                <span>
                  {r.status.toLowerCase()}
                  {'targetDate' in r && r.targetDate
                    ? ' · ' + r.targetDate
                    : ''}
                </span>
                {'goal' in r && r.goal && <span>Goal: {r.goal.title}</span>}
              </button>
            ))
          )}
          {cursor && (
            <button onClick={() => void list(cursor).catch(report)}>
              Load more {kind}
            </button>
          )}
        </section>
        <section className="memory-detail" aria-label={label + ' detail'}>
          {editing ? (
            <form className="goal-form" onSubmit={(e) => void save(e)}>
              <h2>
                {editing === 'create' ? 'Create' : 'Edit'} {label}
              </h2>
              <label>
                Title
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </label>
              <label>
                Description
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={8}
                />
              </label>
              {project ? (
                <GoalPicker
                  value={goalId}
                  onChange={setGoalId}
                  disabled={busy}
                />
              ) : (
                <label>
                  Target date
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              )}
              <button disabled={busy || !title.trim() || (project && !goalId)}>
                Save {label}
              </button>{' '}
              <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={busy}
              >
                Cancel edit
              </button>
            </form>
          ) : selected ? (
            <>
              <h2>{selected.title}</h2>
              <p>
                {selected.status.toLowerCase()} · Status changed{' '}
                {timestamp(selected.statusChangedAt)}
              </p>
              {'goal' in selected && selected.goal && (
                <p>
                  Goal:{' '}
                  <Link href={'/goals?goal=' + selected.goalId}>
                    {selected.goal.title}
                  </Link>{' '}
                  ({selected.goal.status.toLowerCase()})
                </p>
              )}
              {'targetDate' in selected && selected.targetDate && (
                <p>Target date: {selected.targetDate}</p>
              )}
              <Markdown>{selected.description}</Markdown>
              {archived && (
                <p>
                  This Project is archived. Restore it before editing or
                  changing related Memories.
                </p>
              )}
              <div className="goal-actions">
                {!archived && (
                  <button onClick={() => edit('edit')} disabled={busy}>
                    Edit {label}
                  </button>
                )}
                <label>
                  {archived ? 'Restore to' : 'Status'}
                  <select
                    value={
                      nextStatus === 'ARCHIVED' && archived ? '' : nextStatus
                    }
                    onChange={(e) => setNextStatus(e.target.value)}
                  >
                    <option value="" disabled>
                      Choose status
                    </option>
                    {statuses
                      .filter((s) => !archived || s !== 'ARCHIVED')
                      .map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                  </select>
                </label>
                <button
                  disabled={
                    busy ||
                    !nextStatus ||
                    (archived && nextStatus === 'ARCHIVED')
                  }
                  onClick={() => void patch({ status: nextStatus })}
                >
                  {archived ? 'Restore Project' : 'Change status'}
                </button>
                <button onClick={() => setConfirm(true)} disabled={busy}>
                  Delete {label}
                </button>
              </div>
              {project && !archived && (
                <section>
                  <h3>Reassign Project</h3>
                  <GoalPicker
                    value={goalId}
                    onChange={setGoalId}
                    disabled={busy}
                  />
                  <button
                    disabled={busy || !goalId}
                    onClick={() => void patch({ goalId })}
                  >
                    Reassign Project
                  </button>
                </section>
              )}
              {!project && (
                <GoalProjects
                  key={'projects:' + selected.id}
                  goalId={selected.id}
                  onError={report}
                />
              )}
              <RelatedMemories
                key={'memories:' + selected.id}
                kind={kind}
                id={selected.id}
                readOnly={archived}
                onChange={refreshRelations}
                onError={report}
              />
            </>
          ) : (
            <p>Select a {label.toLowerCase()} or create one.</p>
          )}
        </section>
      </div>
      {confirm && (
        <dialog ref={dialog} onCancel={() => setConfirm(false)}>
          <h2>Delete {label} permanently?</h2>
          <p>
            {project
              ? 'The Goal and linked Memories will remain.'
              : 'A Goal with Projects cannot be deleted. Reassign or delete its Projects first. Linked Memories will remain.'}
          </p>
          <button
            ref={cancelDelete}
            onClick={() => setConfirm(false)}
            disabled={busy}
          >
            Keep {label}
          </button>{' '}
          <button onClick={() => void remove()} disabled={busy}>
            Permanently delete {label}
          </button>
        </dialog>
      )}
    </>
  );
}
function GoalProjects({
  goalId,
  onError,
}: {
  goalId: string;
  onError: (e: unknown) => void;
}) {
  const [rows, setRows] = useState<ProjectView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const load = useCallback(
    async (next?: string, signal?: AbortSignal) => {
      const p = await json<Page<ProjectView>>(
        '/projects?status=all&goalId=' +
          goalId +
          (next ? '&cursor=' + encodeURIComponent(next) : ''),
        signal,
      );
      if (signal?.aborted) return;
      setRows((old) => (next ? [...old, ...p.data] : p.data));
      setCursor(p.page.nextCursor);
    },
    [goalId],
  );
  useEffect(() => {
    const c = new AbortController();
    void Promise.resolve()
      .then(() => load(undefined, c.signal))
      .catch((e) => {
        if (!c.signal.aborted) onError(e);
      });
    return () => c.abort();
  }, [load, onError]);
  return (
    <section>
      <h3>Projects</h3>
      <Link href={'/projects?create=1&goal=' + goalId}>
        Create Project for this Goal
      </Link>
      {!rows.length && <p>No Projects. A Goal can stand on its own.</p>}
      {rows.map((p) => (
        <p key={p.id}>
          <Link href={'/projects?project=' + p.id}>{p.title}</Link> ·{' '}
          {p.status.toLowerCase()}
        </p>
      ))}
      {cursor && (
        <button onClick={() => void load(cursor).catch(onError)}>
          Load more Projects
        </button>
      )}
    </section>
  );
}
