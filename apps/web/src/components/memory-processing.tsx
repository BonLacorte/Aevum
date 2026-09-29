'use client';
import { useEffect, useRef, useState } from 'react';
import type { MemoryProcessing as Processing } from '@aevum/shared';
import { json, mutate } from '../lib/chat-api';
export function MemoryProcessing({
  messageId,
  initial,
  onError,
  basePath,
  retryPath,
}: {
  messageId: string;
  initial: Processing;
  onError?: (e: unknown) => void;
  basePath?: string;
  retryPath?: string;
}) {
  const endpoint = basePath ?? `/messages/${messageId}/memory-processing`;
  const [state, setState] = useState(initial),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [paused, setPaused] = useState(false);
  const retryKey = useRef<{ version: number; key: string } | null>(null);
  useEffect(() => {
    if (!['PENDING', 'PROCESSING'].includes(state.status)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let count = 0;
    const poll = async () => {
      try {
        const result = await json<{ processing: Processing | null }>(
          endpoint,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (result.processing) setState(result.processing);
        if (
          result.processing &&
          ['PENDING', 'PROCESSING'].includes(result.processing.status)
        ) {
          if (++count < 150) timer = setTimeout(() => void poll(), 2000);
          else setPaused(true);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setNotice('Could not refresh Memory processing.');
          setPaused(true);
          onError?.(e);
        }
      }
    };
    timer = setTimeout(() => void poll(), 2000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [endpoint, state.status, onError]);
  async function refresh() {
    try {
      const r = await json<{ processing: Processing | null }>(endpoint);
      if (r.processing) setState(r.processing);
      setNotice('');
    } catch (e) {
      onError?.(e);
      setNotice('Could not refresh Memory processing.');
    }
  }
  async function retry() {
    setBusy(true);
    setNotice('');
    try {
      if (retryKey.current?.version !== state.version)
        retryKey.current = { version: state.version, key: crypto.randomUUID() };
      const response = await mutate(
        retryPath ?? `${endpoint}/retry`,
        'POST',
        {},
        {
          'X-Resource-Version': String(state.version),
          'Idempotency-Key': retryKey.current.key,
        },
      );
      const result = (await response.json()) as { processing: Processing };
      setState(result.processing);
      retryKey.current = null;
      setPaused(false);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Retry failed.');
      onError?.(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="memory-processing">
      <span>Memory processing: {state.status.toLowerCase()}</span>
      {state.status === 'FAILED' && (
        <button
          className="text-button"
          disabled={busy}
          onClick={() => void retry()}
        >
          Retry Memory Processing
        </button>
      )}
      {paused && (
        <button className="text-button" onClick={() => void refresh()}>
          Refresh Memory status
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
