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
  ChatGenerationState,
  ChatMessage,
  ConversationSummary,
  Page,
} from '@aevum/shared';
import { ApiError, json, mutate, readGeneration } from '../lib/chat-api';
import { Account } from './account';
import { Markdown } from './markdown';
import { MemoryProcessing } from './memory-processing';
import { Sources, RetrievalNotice } from './sources';
import { locateSource } from '../lib/locate-source';
interface Profile {
  displayName: string | null;
  timezone: string;
  locale: string;
}
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.';
export function Chat() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [auth, setAuth] = useState<
    'loading' | 'signed-out' | 'ready' | 'error'
  >('loading');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [filter, setFilter] = useState('active');
  const [listCursor, setListCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageCursor, setMessageCursor] = useState<string | null>(null);
  const [state, setState] = useState<ChatGenerationState | null>(null);
  const [draft, setDraft] = useState('');
  const [title, setTitle] = useState('');
  const [transient, setTransient] = useState('');
  const [transientStatus, setTransientStatus] = useState('');
  const [retrievalStatus, setRetrievalStatus] =
    useState<ChatMessage['retrievalStatus']>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    kind: 'conversation' | 'message';
    id: string;
  } | null>(null);
  const stream = useRef<AbortController | null>(null);
  const deletionDialog = useRef<HTMLDialogElement | null>(null);
  const keepButton = useRef<HTMLButtonElement | null>(null);
  const current = useRef<string | null>(null);
  const alive = useRef(true);
  const createKey = useRef<string | null>(null);
  const sendKey = useRef<{ content: string; key: string } | null>(null);
  const report = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      stream.current?.abort();
      setAuth('signed-out');
      setProfile(null);
      setMessages([]);
      setConversations([]);
      setSelected(null);
      current.current = null;
      setTransient('');
    } else setNotice(errorText(error));
  }, []);
  const loadList = useCallback(
    async (cursor?: string) => {
      const result = await json<Page<ConversationSummary>>(
        `/conversations?status=${filter}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      );
      if (!alive.current) return;
      setConversations((previous) =>
        cursor
          ? [
              ...previous,
              ...result.data.filter(
                (c) => !previous.some((p) => p.id === c.id),
              ),
            ]
          : result.data,
      );
      setListCursor(result.page.nextCursor);
    },
    [filter],
  );
  const loadHistory = useCallback(async (id: string, cursor?: string) => {
    const result = await json<Page<ChatMessage>>(
      `/conversations/${id}/messages?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    );
    if (current.current !== id || !alive.current) return;
    setMessages((previous) =>
      cursor
        ? [
            ...previous,
            ...result.data.filter((m) => !previous.some((p) => p.id === m.id)),
          ]
        : result.data,
    );
    setMessageCursor(result.page.nextCursor);
  }, []);
  const refreshState = useCallback(async (id: string) => {
    const result = await json<ChatGenerationState>(
      `/conversations/${id}/generation-state`,
    );
    if (current.current === id && alive.current) setState(result);
    return result;
  }, []);
  const refreshAllHistory = useCallback(async (id: string) => {
    const rows: ChatMessage[] = [];
    let cursor: string | null = null;
    do {
      const page: Page<ChatMessage> = await json(
        `/conversations/${id}/messages?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      );
      rows.push(...page.data);
      cursor = page.page.nextCursor;
      if (current.current !== id || !alive.current) return;
    } while (cursor);
    setMessages(rows);
    setMessageCursor(null);
  }, []);
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    void json<Profile>('/users/me', controller.signal)
      .then((value) => {
        setProfile(value);
        setAuth('ready');
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          if (error instanceof ApiError && error.status === 401)
            setAuth('signed-out');
          else {
            setAuth('error');
            report(error);
          }
        }
      });
    return () => {
      alive.current = false;
      controller.abort();
      stream.current?.abort();
    };
  }, [report]);
  useEffect(() => {
    if (auth === 'ready') void loadList().catch(report);
  }, [auth, loadList, report]);
  useEffect(() => {
    if (auth !== 'ready') return;
    const id = new URLSearchParams(window.location.search).get('conversation');
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    const controller = new AbortController();
    void json<ConversationSummary>(`/conversations/${id}`, controller.signal)
      .then(async (conversation) => {
        if (controller.signal.aborted) return;
        current.current = id;
        setSelected(conversation);
        setTitle(conversation.title ?? '');
        setLoadingHistory(true);
        try {
          const target = new URLSearchParams(window.location.search).get(
            'message',
          );
          if (target && /^[0-9a-f-]{36}$/i.test(target)) {
            const result = await locateSource<ChatMessage>(
              `/conversations/${id}/messages`,
              target,
              controller.signal,
            );
            if (!controller.signal.aborted && current.current === id) {
              setMessages(result.data);
              setMessageCursor(result.page.nextCursor);
              if (!result.found)
                setNotice(
                  result.page.nextCursor
                    ? 'Message not found in the first 2,000 messages. Load more messages to continue.'
                    : 'This source message is no longer available.',
                );
            }
            await refreshState(id);
          } else await Promise.all([loadHistory(id), refreshState(id)]);
        } finally {
          if (!controller.signal.aborted) setLoadingHistory(false);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) report(e);
      });
    return () => controller.abort();
  }, [auth, loadHistory, refreshState, report]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('conversation') !== selected?.id) return;
    const target = params.get('message');
    if (target && messages.some((m) => m.id === target)) {
      document.getElementById(`message-${target}`)?.focus();
    }
  }, [messages, selected?.id]);
  useEffect(() => {
    if (confirmation && deletionDialog.current) {
      const dialog = deletionDialog.current;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      keepButton.current?.focus();
    }
  }, [confirmation]);
  useEffect(() => {
    if (!selected || busy || !state?.activeAttempt) return;
    const id = selected.id;
    const timer = setTimeout(() => {
      void refreshState(id)
        .then(async (next) => {
          if (!next.activeAttempt) {
            await refreshAllHistory(id);
            if (current.current !== id) return;
            if (next.latestAttempt?.status === 'COMPLETED') {
              setTransient('');
              setTransientStatus('');
            } else
              setTransientStatus((value) =>
                value
                  ? 'Not saved. This answer is visible only in this page.'
                  : '',
              );
          }
        })
        .catch(report);
    }, state.reconcileAfterMs);
    return () => clearTimeout(timer);
  }, [selected, busy, state, refreshState, refreshAllHistory, report]);
  async function select(c: ConversationSummary) {
    stream.current?.abort();
    current.current = c.id;
    setSelected(c);
    setTitle(c.title ?? '');
    setMessages([]);
    setState(null);
    setDraft('');
    setTransient('');
    setTransientStatus('');
    setNotice('');
    setConfirmation(null);
    setBusy(false);
    setLoadingHistory(true);
    try {
      await Promise.all([loadHistory(c.id), refreshState(c.id)]);
    } catch (error) {
      report(error);
    } finally {
      if (current.current === c.id) setLoadingHistory(false);
    }
  }
  async function newConversation() {
    setNotice('');
    setBusy(true);
    try {
      createKey.current ??= crypto.randomUUID();
      const c = (await (
        await mutate(
          '/conversations',
          'POST',
          {},
          { 'Idempotency-Key': createKey.current },
        )
      ).json()) as ConversationSummary;
      createKey.current = null;
      await loadList();
      await select(c);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  async function generate(id: string, userMessageId: string) {
    setRetrievalStatus(null);
    const controller = new AbortController();
    stream.current = controller;
    setStreaming(true);
    setTransient('');
    setTransientStatus('Generating…');
    try {
      const response = await mutate(
        `/conversations/${id}/generations`,
        'POST',
        { userMessageId },
        { 'Idempotency-Key': crypto.randomUUID() },
        controller.signal,
      );
      await readGeneration(response, (event) => {
        if (current.current !== id) return;
        if (event.type === 'context') setRetrievalStatus(event.retrievalStatus);
        if (event.type === 'text_delta')
          setTransient((value) => value + event.text);
        if (event.type === 'completed') {
          setTransient('');
          setTransientStatus('');
        }
        if (event.type === 'failed' || event.type === 'cancelled') {
          setTransient('');
          setTransientStatus('');
          setNotice(
            event.type === 'cancelled'
              ? 'Generation cancelled. Your message is saved.'
              : `Unable to finish this response (${event.code}). Your message is saved.`,
          );
        }
        if (event.type === 'generated_but_not_saved')
          setTransientStatus(
            'Not saved. This answer is visible only in this page.',
          );
        if (event.type === 'save_status_unconfirmed')
          setTransientStatus(
            'Save status could not be confirmed. Checking saved history…',
          );
      });
    } catch (error) {
      if (current.current !== id) return;
      if (controller.signal.aborted) {
        setTransient('');
        setTransientStatus('');
        setNotice('Generation cancelled. Your message is saved.');
      } else {
        setState(null);
        setTransientStatus(
          error instanceof ApiError
            ? ''
            : 'Save status could not be confirmed. Refresh to check saved history.',
        );
        report(error);
      }
    } finally {
      if (stream.current === controller) {
        stream.current = null;
        setStreaming(false);
      }
      if (current.current === id && alive.current) {
        try {
          const next = await refreshState(id);
          await refreshAllHistory(id);
          if (next.latestAttempt?.status === 'COMPLETED') {
            setTransient('');
            setTransientStatus('');
          }
          await loadList();
        } catch (error) {
          report(error);
        }
      }
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (
      !selected ||
      busy ||
      selected.archivedAt ||
      state?.activeAttempt ||
      !draft.trim()
    )
      return;
    const id = selected.id;
    setBusy(true);
    setNotice('');
    try {
      if (!sendKey.current || sendKey.current.content !== draft)
        sendKey.current = { content: draft, key: crypto.randomUUID() };
      const message = (await (
        await mutate(
          `/conversations/${id}/messages`,
          'POST',
          { content: draft },
          { 'Idempotency-Key': sendKey.current.key },
        )
      ).json()) as ChatMessage;
      if (current.current !== id) return;
      sendKey.current = null;
      setDraft('');
      setMessages((previous) => [
        ...previous.filter((m) => m.id !== message.id),
        message,
      ]);
      await generate(id, message.id);
    } catch (error) {
      report(error);
    } finally {
      if (current.current === id) setBusy(false);
    }
  }
  async function retry() {
    if (!selected || !state?.eligible || !state.userMessageId || busy) return;
    const id = selected.id;
    setBusy(true);
    setNotice('');
    try {
      await generate(id, state.userMessageId);
    } finally {
      if (current.current === id) setBusy(false);
    }
  }
  async function metadata(body: object) {
    if (!selected) return;
    try {
      const c = (await (
        await mutate(`/conversations/${selected.id}`, 'PATCH', body, {
          'X-Resource-Version': String(selected.version),
        })
      ).json()) as ConversationSummary;
      setSelected(c);
      setTitle(c.title ?? '');
      await refreshState(c.id);
      await loadList();
      setNotice('Conversation updated.');
    } catch (error) {
      report(error);
    }
  }
  async function remove() {
    if (!confirmation || !selected) return;
    try {
      const all = confirmation.kind === 'conversation';
      await mutate(
        all
          ? `/conversations/${confirmation.id}`
          : `/messages/${confirmation.id}`,
        'DELETE',
        undefined,
        all ? { 'X-Resource-Version': String(selected.version) } : {},
      );
      stream.current?.abort();
      setConfirmation(null);
      setTransient('');
      setTransientStatus('');
      if (all) {
        current.current = null;
        setSelected(null);
        setMessages([]);
        setState(null);
        setBusy(false);
        await loadList();
      } else {
        await refreshAllHistory(selected.id);
        await refreshState(selected.id);
      }
      setNotice('Permanently deleted.');
    } catch (error) {
      report(error);
    }
  }
  async function refresh() {
    if (!selected) return;
    try {
      const c = await json<ConversationSummary>(
        `/conversations/${selected.id}`,
      );
      setSelected(c);
      setTitle(c.title ?? '');
      const next = await refreshState(c.id);
      await refreshAllHistory(c.id);
      if (next.latestAttempt?.status === 'COMPLETED') {
        setTransient('');
        setTransientStatus('');
      }
      setNotice('Saved history refreshed.');
    } catch (error) {
      report(error);
    }
  }
  if (auth === 'loading') return <p role="status">Opening your space…</p>;
  if (auth === 'signed-out')
    return (
      <>
        <h1>A place to think.</h1>
        <p className="description">Your conversations, in your own space.</p>
        <Account />
      </>
    );
  if (auth === 'error')
    return (
      <>
        <p role="alert">{notice}</p>
        <button onClick={() => window.location.reload()}>Try again</button>
      </>
    );
  return (
    <div className="chat-shell">
      <aside className="conversation-sidebar" aria-label="Conversations">
        <div className="sidebar-heading">
          <h2>Your conversations</h2>
          <button onClick={() => void newConversation()} disabled={busy}>
            New conversation
          </button>
        </div>
        <label>
          Show
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All conversations</option>
          </select>
        </label>
        <nav className="conversation-list">
          {conversations.map((c) => (
            <button
              className={`conversation-item ${selected?.id === c.id ? 'selected' : ''}`}
              key={c.id}
              onClick={() => void select(c)}
              aria-current={selected?.id === c.id ? 'page' : undefined}
            >
              <span>{c.title ?? 'Untitled conversation'}</span>
              {c.archivedAt && <small>Archived</small>}
            </button>
          ))}
        </nav>
        {!conversations.length && (
          <p className="muted">No conversations here yet.</p>
        )}
        {listCursor && (
          <button
            className="secondary"
            onClick={() => void loadList(listCursor).catch(report)}
          >
            More conversations
          </button>
        )}
        <Link className="account-link" href="/account">
          Account & profile
        </Link>
        <Link className="account-link" href="/memories">
          Memories
        </Link>
        <Link className="account-link" href="/goals">
          Goals
        </Link>
        <Link className="account-link" href="/projects">
          Projects
        </Link>
      </aside>
      <section className="conversation-panel" aria-label="Chat">
        {!selected ? (
          <div className="chat-empty">
            <p className="eyebrow">A little room for your thoughts</p>
            <h1>
              {profile?.displayName
                ? `Hello, ${profile.displayName}.`
                : 'What’s on your mind?'}
            </h1>
            <p>Start a conversation to think something through.</p>
            <button disabled={busy} onClick={() => void newConversation()}>
              Start a conversation
            </button>
          </div>
        ) : (
          <>
            <header className="conversation-header">
              <h1>{selected.title ?? 'Untitled conversation'}</h1>
              <div className="actions">
                <button className="secondary" onClick={() => void refresh()}>
                  Refresh history
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    void metadata({ archived: !selected.archivedAt })
                  }
                >
                  {selected.archivedAt ? 'Restore' : 'Archive'}
                </button>
                <button
                  className="danger"
                  onClick={() =>
                    setConfirmation({ kind: 'conversation', id: selected.id })
                  }
                >
                  Delete conversation
                </button>
              </div>
              <details>
                <summary>Rename conversation</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void metadata({ title: title.trim() || null });
                  }}
                >
                  <label>
                    Title
                    <input
                      value={title}
                      maxLength={200}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <button type="submit">Save title</button>
                </form>
              </details>
            </header>
            {selected.archivedAt && (
              <p className="chat-banner">
                This conversation is archived. Restore it to continue.
              </p>
            )}
            <div
              className="message-history"
              aria-label="Message history"
              aria-busy={loadingHistory}
            >
              {loadingHistory && <p role="status">Loading messages…</p>}
              {!loadingHistory && !messages.length && (
                <p className="empty-history">
                  Begin with a question, an idea, or whatever you’re thinking
                  about.
                </p>
              )}
              {messages.map((m) => (
                <article
                  key={m.id}
                  id={`message-${m.id}`}
                  tabIndex={-1}
                  className={`message ${m.role.toLowerCase()}`}
                >
                  <div className="message-meta">
                    <strong>{m.role === 'USER' ? 'You' : 'Aevum'}</strong>
                    <time dateTime={m.createdAt}>
                      {new Intl.DateTimeFormat(profile?.locale, {
                        timeZone: profile?.timezone,
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }).format(new Date(m.createdAt))}
                    </time>
                    <button
                      className="text-button"
                      aria-label={`Delete ${m.role === 'USER' ? 'your' : 'assistant'} message ${m.sequence}`}
                      onClick={() =>
                        setConfirmation({ kind: 'message', id: m.id })
                      }
                    >
                      Delete
                    </button>
                  </div>
                  <Markdown>{m.content}</Markdown>
                  <Sources
                    message={m}
                    timezone={profile?.timezone ?? 'UTC'}
                    locale={profile?.locale ?? 'en-US'}
                  />
                  {m.role === 'USER' && m.memoryProcessing && (
                    <MemoryProcessing
                      key={`${m.id}:${m.memoryProcessing.version}`}
                      messageId={m.id}
                      initial={m.memoryProcessing}
                      onError={report}
                    />
                  )}
                </article>
              ))}
              {messageCursor && (
                <button
                  className="secondary"
                  onClick={() =>
                    void loadHistory(selected.id, messageCursor).catch(report)
                  }
                >
                  Load next messages
                </button>
              )}
              {(transient || transientStatus) && (
                <article className="message assistant transient">
                  <strong>Aevum</strong>
                  <Markdown>{transient}</Markdown>
                  <RetrievalNotice status={retrievalStatus} />
                  <p role="status">{transientStatus}</p>
                </article>
              )}
            </div>
            {state?.activeAttempt && !busy && (
              <p className="chat-banner" role="status">
                A response is in progress. Waiting for its saved status…
              </p>
            )}
            {state?.eligible && !busy && (
              <button
                className="retry-button secondary"
                onClick={() => void retry()}
              >
                {state.latestAttempt ? 'Retry response' : 'Generate response'}
              </button>
            )}
            <form className="composer" onSubmit={(e) => void send(e)}>
              <label htmlFor="message-input">Your message</label>
              <textarea
                id="message-input"
                value={draft}
                maxLength={50000}
                rows={3}
                disabled={Boolean(
                  selected.archivedAt || busy || state?.activeAttempt,
                )}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write what’s on your mind…"
              />
              <div className="composer-actions">
                <span className="muted">
                  {draft.length.toLocaleString()} / 50,000
                </span>
                {busy ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => stream.current?.abort()}
                    disabled={!streaming}
                  >
                    Cancel response
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      !draft.trim() ||
                      Boolean(selected.archivedAt || state?.activeAttempt)
                    }
                  >
                    Send message
                  </button>
                )}
              </div>
            </form>
          </>
        )}
        {notice && (
          <p className="chat-notice" role="status">
            {notice}
          </p>
        )}
        {confirmation && (
          <dialog
            ref={deletionDialog}
            className="delete-confirmation"
            role="alertdialog"
            aria-label="Confirm permanent deletion"
            onCancel={() => setConfirmation(null)}
          >
            <h2>Permanently delete this {confirmation.kind}?</h2>
            <p>This cannot be undone.</p>
            <div className="actions">
              <button className="danger" onClick={() => void remove()}>
                Delete permanently
              </button>
              <button
                className="secondary"
                ref={keepButton}
                onClick={() => setConfirmation(null)}
              >
                Keep it
              </button>
            </div>
          </dialog>
        )}
      </section>
    </div>
  );
}
