'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { ChatMessage, SourcesResponse } from '@aevum/shared';
import { json } from '../lib/chat-api';
import { Markdown } from './markdown';

export function RetrievalNotice({
  status,
}: {
  status?: ChatMessage['retrievalStatus'];
}) {
  if (status === 'DEGRADED')
    return (
      <p className="retrieval-notice" role="status">
        Personal context search was limited for this response.
      </p>
    );
  if (status === 'UNAVAILABLE')
    return (
      <p className="retrieval-notice" role="status">
        Long-term personal context was unavailable for this response.
      </p>
    );
  return null;
}
export function Sources({
  message,
  timezone,
  locale,
}: {
  message: ChatMessage;
  timezone: string;
  locale: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SourcesResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function expand() {
    request.current?.abort();
    if (open) {
      setOpen(false);
      setData(null);
      return;
    }
    setOpen(true);
    setData(null);
    setError('');
    setLoading(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await json<SourcesResponse>(
        `/messages/${message.id}/sources`,
        controller.signal,
      );
      if (!controller.signal.aborted) setData(result);
    } catch {
      if (!controller.signal.aborted)
        setError('Sources could not be loaded. Close and reopen to try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  if (message.role !== 'ASSISTANT') return null;
  return (
    <>
      <RetrievalNotice status={message.retrievalStatus} />
      {!!message.sourceCount && (
        <div className="response-sources">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => void expand()}
          >
            Sources ({data?.data.length ?? message.sourceCount})
          </button>
          {open && (
            <section id={id} aria-label="Response sources" aria-busy={loading}>
              <p>
                These are the personal Memory, Journal, Goal, Project and
                conversation sources Aevum provided to the model for this
                response.
              </p>
              {loading && <p role="status">Loading sources…</p>}
              {error && <p role="alert">{error}</p>}
              {data?.data.length === 0 && <p>No sources remain available.</p>}
              {data?.data.map((source) => (
                <article key={source.label} className="source-item">
                  <h4>
                    {source.journalSnapshot
                      ? `Journal · ${source.journalSnapshot.title ?? 'Untitled entry'}`
                      : source.snapshot
                        ? `${source.kind === 'GOAL' ? 'Goal' : 'Project'} · ${source.snapshot.title}`
                        : source.kind === 'MEMORY'
                          ? `Memory · ${source.memoryType} · Version ${source.memoryVersion}`
                          : source.conversationTitle || 'Conversation'}
                  </h4>
                  {source.historical && (
                    <p>Historical version used for this response</p>
                  )}
                  {source.changedSinceResponse && (
                    <p>
                      Changed since this response. The snapshot below is the
                      version used.
                    </p>
                  )}
                  {source.journalSnapshot ? (
                    <time dateTime={source.journalSnapshot.entryDate}>
                      {source.journalSnapshot.entryDate}
                    </time>
                  ) : (
                    <time dateTime={source.createdAt}>
                      {new Date(source.createdAt).toLocaleString(locale, {
                        timeZone: timezone,
                      })}
                    </time>
                  )}
                  {source.validFrom && (
                    <p>
                      From {source.validFrom}
                      {source.validUntil ? ` to ${source.validUntil}` : ''}
                    </p>
                  )}
                  {source.journalSnapshot ? (
                    <>
                      {source.journalPartial && (
                        <p>
                          Partial excerpt — only this portion was supplied to
                          the model.
                        </p>
                      )}
                      <Markdown>{source.journalSnapshot.body}</Markdown>
                      <a
                        href={`/journal?entry=${source.journalEntryId}&version=${source.journalEntryVersionId}`}
                      >
                        Open exact Journal version
                      </a>
                    </>
                  ) : source.snapshot ? (
                    <>
                      <p>Status when supplied: {source.snapshot.status}</p>
                      {source.snapshot.targetDate && (
                        <p>
                          Target date when supplied:{' '}
                          {source.snapshot.targetDate}
                        </p>
                      )}
                      <Markdown>{source.snapshot.description}</Markdown>
                    </>
                  ) : (
                    <Markdown>{source.text}</Markdown>
                  )}
                  <a
                    href={
                      source.kind === 'JOURNAL'
                        ? `/journal?entry=${source.journalEntryId}`
                        : source.kind === 'GOAL'
                          ? `/goals?goal=${source.goalId}`
                          : source.kind === 'PROJECT'
                            ? `/projects?project=${source.projectId}`
                            : source.kind === 'MEMORY'
                              ? `/memories?memory=${source.memoryId}&version=${source.memoryVersionId}`
                              : `/?conversation=${source.conversationId}&message=${source.messageId}`
                    }
                  >
                    {source.kind === 'JOURNAL'
                      ? 'Open current Journal entry'
                      : source.kind === 'GOAL'
                        ? 'Open current Goal'
                        : source.kind === 'PROJECT'
                          ? 'Open current Project'
                          : source.kind === 'MEMORY'
                            ? 'Open Memory version'
                            : 'Open conversation message'}
                  </a>
                </article>
              ))}
            </section>
          )}
        </div>
      )}
    </>
  );
}
