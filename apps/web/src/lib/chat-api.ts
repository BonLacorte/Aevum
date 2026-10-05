import type { ChatGenerationEvent } from '@aevum/shared';
import { privacySignal, clearPersonalState } from './privacy-state';
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    detail: string,
  ) {
    super(detail);
  }
}
const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
export async function api(path: string, init: RequestInit = {}) {
  if (!base) throw new Error('API address is not configured.');
  const response = await fetch(`${base}${path}`, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    signal: init.signal
      ? AbortSignal.any([init.signal, privacySignal()])
      : privacySignal(),
  });
  if (!response.ok) {
    if (response.status === 401) clearPersonalState(false);
    const problem = (await response.json().catch(() => ({}))) as {
      code?: string;
      detail?: string;
    };
    throw new ApiError(
      response.status,
      problem.code ?? 'REQUEST_FAILED',
      problem.detail ?? 'The request failed. Please try again.',
    );
  }
  return response;
}
export async function json<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await api(path, { signal })).json() as Promise<T>;
}
export async function mutate(
  path: string,
  method: string,
  body?: object,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
) {
  const csrf = await json<{ csrfToken: string }>('/auth/csrf', signal);
  return api(path, {
    method,
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf.csrfToken,
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
const types = new Set([
  'started',
  'context',
  'text_delta',
  'completed',
  'failed',
  'cancelled',
  'generated_but_not_saved',
  'save_status_unconfirmed',
]);
export async function readGeneration(
  response: Response,
  onEvent: (event: ChatGenerationEvent) => void,
) {
  if (
    !response.headers.get('content-type')?.includes('application/x-ndjson') ||
    !response.body
  )
    throw new Error(
      'Invalid generation response. Refresh to check its status.',
    );
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  let terminal = false;
  let attemptId: string | undefined;
  const line = (text: string) => {
    if (!text.trim()) return;
    const event = JSON.parse(text) as ChatGenerationEvent;
    if (
      !types.has(event.type) ||
      typeof event.requestId !== 'string' ||
      typeof event.generationAttemptId !== 'string' ||
      (event.type === 'text_delta' && typeof event.text !== 'string') ||
      terminal ||
      (attemptId && attemptId !== event.generationAttemptId)
    )
      throw new Error(
        'Invalid generation stream. Refresh to check its status.',
      );
    attemptId = event.generationAttemptId;
    if (
      event.type === 'context' &&
      (!['COMPLETED', 'DEGRADED', 'UNAVAILABLE'].includes(
        event.retrievalStatus ?? '',
      ) ||
        !['HYBRID', 'LEXICAL_ONLY', 'NONE'].includes(
          event.retrievalMode ?? '',
        ) ||
        !Number.isInteger(event.preparedEvidenceCount) ||
        event.preparedEvidenceCount! < 0 ||
        event.preparedEvidenceCount! > 50)
    )
      throw new Error('Invalid context event.');
    terminal = !['started', 'context', 'text_delta'].includes(event.type);
    onEvent(event);
  };
  try {
    while (true) {
      const chunk = await reader.read();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      if (buffer.length > 1048576)
        throw new Error('Generation stream exceeded the supported size.');
      let index: number;
      while ((index = buffer.indexOf('\n')) >= 0) {
        line(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
      }
      if (chunk.done) break;
    }
    if (buffer.trim()) line(buffer);
    if (!terminal)
      throw new Error('The connection ended before save status was confirmed.');
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
