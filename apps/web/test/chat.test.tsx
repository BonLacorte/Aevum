import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ChatGenerationEvent,
  ChatGenerationState,
  ChatMessage,
} from '@aevum/shared';
import { Chat } from '../src/components/chat';
import { Markdown } from '../src/components/markdown';
import { readGeneration } from '../src/lib/chat-api';
const c = {
  id: 'conversation',
  title: 'A test conversation',
  version: 1,
  archivedAt: null,
  lastActivityAt: '2026-09-23T00:00:00Z',
};
const profile = { displayName: 'Tester', timezone: 'UTC', locale: 'en-US' };
const response = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const event = (
  type: ChatGenerationEvent['type'],
  extra = {},
): ChatGenerationEvent => ({
  type,
  generationAttemptId: 'attempt',
  requestId: 'request',
  ...extra,
});
const ndjson = (events: ChatGenerationEvent[]) =>
  new Response(events.map((e) => JSON.stringify(e)).join('\n') + '\n', {
    headers: { 'content-type': 'application/x-ndjson' },
  });
let messages: ChatMessage[];
let generationState: ChatGenerationState;
let generation: () => Response;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  messages = [];
  generationState = {
    activeAttempt: null,
    latestAttempt: null,
    userMessageId: null,
    eligible: false,
    reason: 'NO_ELIGIBLE_MESSAGE',
    reconcileAfterMs: 2000,
  };
  generation = () => {
    messages.push({
      id: 'assistant',
      conversationId: c.id,
      role: 'ASSISTANT',
      content: 'A saved answer',
      sequence: '2',
      createdAt: '2026-09-23T00:00:01Z',
    });
    generationState.eligible = false;
    return ndjson([
      event('started'),
      event('text_delta', { text: 'A saved answer' }),
      event('completed', { assistantMessageId: 'assistant' }),
    ]);
  };
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/users/me')) return response(profile);
    if (path.endsWith('/auth/csrf')) return response({ csrfToken: 'csrf' });
    if (path.endsWith('/generation-state')) return response(generationState);
    if (path.endsWith('/generations')) return generation();
    if (path.endsWith('/messages')) {
      if (init.method === 'POST') {
        const content = JSON.parse(init.body as string).content as string;
        const message: ChatMessage = {
          id: 'user',
          conversationId: c.id,
          role: 'USER',
          content,
          sequence: '1',
          createdAt: '2026-09-23T00:00:00Z',
        };
        messages.push(message);
        generationState.userMessageId = message.id;
        generationState.eligible = true;
        return response(message, 201);
      }
      return response({ data: messages, page: { nextCursor: null } });
    }
    if (path.endsWith('/conversations'))
      return init.method === 'POST'
        ? response(c, 201)
        : response({ data: [c], page: { nextCursor: null } });
    if (path.endsWith(`/conversations/${c.id}`))
      return response({
        ...c,
        ...JSON.parse((init.body as string) || '{}'),
        archivedAt: init.body?.toString().includes('true')
          ? '2026-09-23T00:00:00Z'
          : null,
        version: 2,
      });
    return response({}, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
});
async function openChat() {
  render(<Chat />);
  fireEvent.click(await screen.findByRole('button', { name: c.title }));
  await screen.findByLabelText('Your message');
  await waitFor(() =>
    expect(screen.queryByText('Loading messages…')).not.toBeInTheDocument(),
  );
}
describe('Phase 2 Chat', () => {
  it('saves USER first with CSRF/idempotency, streams and reconciles durable Assistant', async () => {
    await openChat();
    fireEvent.change(screen.getByLabelText('Your message'), {
      target: { value: 'My question' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A saved answer');
    await waitFor(() =>
      expect(screen.queryByText('Generating…')).not.toBeInTheDocument(),
    );
    const writes = fetchMock.mock.calls.filter(
      ([, init]) => init?.method === 'POST',
    );
    expect(writes[0]![0]).toMatch(/\/messages$/);
    expect(writes[1]![0]).toMatch(/\/generations$/);
    expect(writes[0]![1].headers).toMatchObject({
      'X-CSRF-Token': 'csrf',
      'Idempotency-Key': expect.any(String),
    });
    expect(JSON.parse(writes[1]![1].body as string)).toEqual({
      userMessageId: 'user',
    });
  });
  it('provider unavailable preserves USER and offers generation without duplicate send', async () => {
    generation = () =>
      response(
        {
          code: 'AI_PROVIDER_UNAVAILABLE',
          detail: 'AI generation is not configured or is unavailable.',
        },
        503,
      );
    await openChat();
    fireEvent.change(screen.getByLabelText('Your message'), {
      target: { value: 'Saved question' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText(
      'AI generation is not configured or is unavailable.',
    );
    expect(await screen.findByText('Saved question')).toBeInTheDocument();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Generate response' }),
    );
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(
          ([url, init]) =>
            url.endsWith('/generations') && init?.method === 'POST',
        ),
      ).toHaveLength(2),
    );
    expect(
      fetchMock.mock.calls.filter(
        ([url, init]) => url.endsWith('/messages') && init?.method === 'POST',
      ),
    ).toHaveLength(1);
  });
  it.each(['generated_but_not_saved', 'save_status_unconfirmed'] as const)(
    'distinguishes %s from successful persistence',
    async (type) => {
      generation = () =>
        ndjson([
          event('started'),
          event('text_delta', { text: 'Transient answer' }),
          event(type),
        ]);
      await openChat();
      fireEvent.change(screen.getByLabelText('Your message'), {
        target: { value: 'Question' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      await screen.findByText(
        type === 'generated_but_not_saved'
          ? /Not saved/
          : /Save status could not be confirmed/,
      );
      expect(messages.every((m) => m.role === 'USER')).toBe(true);
    },
  );
  it('archive disables composer and explicit restore enables it', async () => {
    await openChat();
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Your message')).toBeDisabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Your message')).toBeEnabled(),
    );
  });
  it('Cancel aborts the stream and Retry creates a new generation without another USER', async () => {
    generation = () => {
      const init = fetchMock.mock.calls.at(-1)![1] as RequestInit;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              JSON.stringify(event('started')) +
                '\n' +
                JSON.stringify(
                  event('text_delta', { text: 'Partial fixture' }),
                ) +
                '\n',
            ),
          );
          init.signal?.addEventListener(
            'abort',
            () => controller.error(new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        },
      });
      return new Response(body, {
        headers: { 'content-type': 'application/x-ndjson' },
      });
    };
    await openChat();
    fireEvent.change(screen.getByLabelText('Your message'), {
      target: { value: 'Cancel me' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('Partial fixture');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel response' }));
    await screen.findByText('Generation cancelled. Your message is saved.');
    expect(screen.queryByText('Partial fixture')).not.toBeInTheDocument();
    generation = () =>
      ndjson([
        event('started'),
        event('failed', { code: 'AI_OUTPUT_INCOMPLETE', retryable: true }),
      ]);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Generate response' }),
    );
    await screen.findByText(/Unable to finish this response/);
    const generations = fetchMock.mock.calls.filter(
      ([url, init]) => url.endsWith('/generations') && init?.method === 'POST',
    );
    expect(generations).toHaveLength(2);
    expect(
      (generations[0]![1].headers as Record<string, string>)['Idempotency-Key'],
    ).not.toBe(
      (generations[1]![1].headers as Record<string, string>)['Idempotency-Key'],
    );
    expect(messages).toHaveLength(1);
  });
  it('rename uses metadata version and permanent delete requires explicit confirmation', async () => {
    await openChat();
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Renamed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save title' }));
    await screen.findByRole('heading', { name: 'Renamed' });
    const patch = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'PATCH',
    )!;
    expect(patch[1].headers).toMatchObject({ 'X-Resource-Version': '1' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete conversation' }),
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE'),
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
  });
});
describe('Markdown and NDJSON safety', () => {
  it('removes scripts, unsafe links and remote image loads in user/Assistant Markdown', () => {
    const { container } = render(
      <Markdown>
        {
          '<script>alert(1)</script>\n[unsafe](javascript:alert%281%29)\n![tracking](https://tracker.test/pixel)\n\n| A | B |\n| - | - |\n| 1 | 2 |'
        }
      </Markdown>,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(
      container.querySelector('a')?.getAttribute('href') ?? '',
    ).not.toContain('javascript:');
    expect(container.querySelector('table')).not.toBeNull();
  });
  it('decodes arbitrarily split Unicode frames and rejects missing/duplicate terminal events', async () => {
    const bytes = new TextEncoder().encode(
      JSON.stringify(event('text_delta', { text: '你好🙂' })) +
        '\n' +
        JSON.stringify(event('completed')) +
        '\n',
    );
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const value of bytes) controller.enqueue(Uint8Array.of(value));
        controller.close();
      },
    });
    const received: ChatGenerationEvent[] = [];
    await readGeneration(
      new Response(stream, {
        headers: { 'content-type': 'application/x-ndjson' },
      }),
      (e) => received.push(e),
    );
    expect(received[0]!.text).toBe('你好🙂');
    await expect(
      readGeneration(ndjson([event('started')]), () => {}),
    ).rejects.toThrow(/before save status/);
    await expect(
      readGeneration(
        ndjson([event('completed'), event('completed')]),
        () => {},
      ),
    ).rejects.toThrow(/Invalid/);
  });
});
