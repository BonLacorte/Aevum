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
        Memory search was limited for this response.
      </p>
    );
  if (status === 'UNAVAILABLE')
    return (
      <p className="retrieval-notice" role="status">
        Long-term Memory was unavailable for this response.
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
                These are the personal Memory and conversation sources Aevum
                provided to the model for this response.
              </p>
              {loading && <p role="status">Loading sources…</p>}
              {error && <p role="alert">{error}</p>}
              {data?.data.length === 0 && <p>No sources remain available.</p>}
              {data?.data.map((source) => (
                <article key={source.label} className="source-item">
                  <h4>
                    {source.kind === 'MEMORY'
                      ? `Memory · ${source.memoryType} · Version ${source.memoryVersion}`
                      : source.conversationTitle || 'Conversation'}
                  </h4>
                  {source.historical && (
                    <p>Historical version used for this response</p>
                  )}
                  <time dateTime={source.createdAt}>
                    {new Date(source.createdAt).toLocaleString(locale, {
                      timeZone: timezone,
                    })}
                  </time>
                  {source.validFrom && (
                    <p>
                      From {source.validFrom}
                      {source.validUntil ? ` to ${source.validUntil}` : ''}
                    </p>
                  )}
                  <Markdown>{source.text}</Markdown>
                  <a
                    href={
                      source.kind === 'MEMORY'
                        ? `/memories?memory=${source.memoryId}&version=${source.memoryVersionId}`
                        : `/?conversation=${source.conversationId}&message=${source.messageId}`
                    }
                  >
                    {source.kind === 'MEMORY'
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
