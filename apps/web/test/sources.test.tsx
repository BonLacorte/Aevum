import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  ChatMessage,
  ResponseSource,
  ChatGenerationEvent,
} from '@aevum/shared';
import { Sources, RetrievalNotice } from '../src/components/sources';
import { readGeneration } from '../src/lib/chat-api';
import { locateSource } from '../src/lib/locate-source';
const message: ChatMessage = {
  id: 'assistant',
  conversationId: 'thread',
  role: 'ASSISTANT',
  content: 'answer',
  sequence: '2',
  createdAt: '2026-01-01T00:00:00Z',
  sourceCount: 1,
  retrievalStatus: 'COMPLETED',
  retrievalMode: 'HYBRID',
};
const source: ResponseSource = {
  label: 'E1',
  kind: 'MEMORY',
  text: 'Old exact **preference** <script>bad()</script>',
  createdAt: message.createdAt,
  memoryId: 'memory',
  memoryVersionId: 'version',
  memoryVersion: 1,
  memoryType: 'PREFERENCE',
  historical: true,
  validFrom: null,
  validUntil: null,
  messageId: null,
  conversationId: null,
  conversationTitle: null,
};
afterEach(() => vi.unstubAllGlobals());
it('Sources are lazy, accessible, historical, safe and fetched anew after close', async () => {
  const fetch = vi.fn(
    async () =>
      new Response(JSON.stringify({ data: [source] }), { status: 200 }),
  );
  vi.stubGlobal('fetch', fetch);
  const { container } = render(
    <Sources message={message} timezone="Asia/Manila" locale="en-US" />,
  );
  expect(fetch).not.toHaveBeenCalled();
  const button = screen.getByRole('button', { name: 'Sources (1)' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(button);
  expect(
    await screen.findByText('Historical version used for this response'),
  ).toBeInTheDocument();
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(
    screen.getByRole('link', { name: 'Open Memory version' }),
  ).toHaveAttribute('href', '/memories?memory=memory&version=version');
  expect(container.querySelector('script')).toBeNull();
  expect(screen.getByText(/These are the personal Memory/)).toBeInTheDocument();
  fireEvent.click(button);
  expect(
    screen.queryByText('Historical version used for this response'),
  ).not.toBeInTheDocument();
  fireEvent.click(button);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
});
it('retrieval indicators distinguish unavailable/degraded from deliberate lexical-only success; no USER or zero-source controls', () => {
  const { rerender } = render(
    <Sources
      message={{ ...message, sourceCount: 0, retrievalMode: 'LEXICAL_ONLY' }}
      timezone="UTC"
      locale="en-US"
    />,
  );
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  rerender(<RetrievalNotice status="DEGRADED" />);
  expect(screen.getByRole('status')).toHaveTextContent('limited');
  rerender(<RetrievalNotice status="UNAVAILABLE" />);
  expect(screen.getByRole('status')).toHaveTextContent('unavailable');
  rerender(
    <Sources
      message={{ ...message, role: 'USER' }}
      timezone="UTC"
      locale="en-US"
    />,
  );
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
it('privacy-pruned empty sources and sanitized loading errors are visible', async () => {
  const fetch = vi.fn(
    async () => new Response(JSON.stringify({ data: [] }), { status: 200 }),
  );
  vi.stubGlobal('fetch', fetch);
  render(<Sources message={message} timezone="UTC" locale="en-US" />);
  fireEvent.click(screen.getByRole('button'));
  expect(
    await screen.findByText('No sources remain available.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button')).toHaveTextContent('Sources (0)');
  fireEvent.click(screen.getByRole('button'));
  fetch.mockRejectedValueOnce(new Error('private error'));
  fireEvent.click(screen.getByRole('button'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'could not be loaded',
  );
  expect(screen.queryByText('private error')).not.toBeInTheDocument();
});
it('context NDJSON is nonterminal, validated and can precede text', async () => {
  const common = { requestId: 'r', generationAttemptId: 'a' };
  const events: ChatGenerationEvent[] = [
    { ...common, type: 'started' },
    {
      ...common,
      type: 'context',
      retrievalStatus: 'DEGRADED',
      retrievalMode: 'LEXICAL_ONLY',
      preparedEvidenceCount: 2,
    },
    { ...common, type: 'text_delta', text: 'answer' },
    { ...common, type: 'completed' },
  ];
  const response = () =>
    new Response(events.map((e) => JSON.stringify(e)).join('\n'), {
      headers: { 'Content-Type': 'application/x-ndjson' },
    });
  const seen = vi.fn();
  await readGeneration(response(), seen);
  expect(seen).toHaveBeenCalledTimes(4);
  events[1]!.preparedEvidenceCount = 51;
  await expect(readGeneration(response(), seen)).rejects.toThrow(
    'Invalid context',
  );
});
it('source locating follows pages with a hard cap and retains a continuation cursor', async () => {
  let count = 0;
  const fetch = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          data: [{ id: `item-${++count}` }],
          page: { nextCursor: `page-${count}` },
        }),
      ),
  );
  vi.stubGlobal('fetch', fetch);
  const found = await locateSource(
    '/messages',
    'item-3',
    new AbortController().signal,
  );
  expect(found.found).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(3);
  fetch.mockClear();
  const missing = await locateSource(
    '/messages',
    'absent',
    new AbortController().signal,
  );
  expect(missing.found).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(20);
  expect(missing.page.nextCursor).toBeTruthy();
});
