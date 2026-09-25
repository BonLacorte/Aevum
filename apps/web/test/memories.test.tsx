import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { Memories } from '../src/components/memories';
import { MemoryProcessing } from '../src/components/memory-processing';
import type { MemoryView, MemoryProcessing as Processing } from '@aevum/shared';
const version = {
  id: 'v1',
  version: 1,
  type: 'FACT' as const,
  content: 'I enjoy tea',
  aiImportance: 3,
  confidence: 1,
  validFrom: null,
  validUntil: null,
  authorKind: 'USER_CREATED' as const,
  createdAt: '2026-09-24T00:00:00Z',
};
let memory: MemoryView;
let processing: Processing;
let fetchMock: ReturnType<typeof vi.fn>;
const response = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
beforeEach(() => {
  memory = {
    id: 'm1',
    status: 'ACTIVE',
    version: 1,
    activeVersion: version,
    userImportance: null,
    effectiveImportance: 3,
    supersededByMemoryId: null,
    createdAt: version.createdAt,
    updatedAt: version.createdAt,
  };
  processing = {
    status: 'FAILED',
    version: 2,
    candidateCount: null,
    retryAvailableAt: null,
  };
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace('/api/v1', '');
    const method = init?.method ?? 'GET';
    if (path === '/auth/csrf') return response({ csrfToken: 'csrf-test' });
    if (path.endsWith('/retry')) {
      processing = { ...processing, status: 'PENDING', version: 3 };
      return response({ processing });
    }
    if (path.endsWith('/memory-processing')) return response({ processing });
    if (path.endsWith('/provenance'))
      return response({
        data: [
          {
            id: 'p1',
            originKind: 'USER_CREATED',
            messageId: null,
            conversationId: null,
            sourceExcerpt: null,
          },
        ],
        page: { nextCursor: null },
      });
    if (path.endsWith('/versions'))
      return response({
        data: [memory.activeVersion],
        page: { nextCursor: null },
      });
    if (path === '/memories' && method === 'GET')
      return response({ data: [memory], page: { nextCursor: null } });
    if (path === '/memories' && method === 'POST') {
      const body = JSON.parse(String(init?.body));
      memory = { ...memory, activeVersion: { ...version, ...body } };
      return response(memory, 201);
    }
    if (path === '/memories/m1' && method === 'PATCH') {
      const body = JSON.parse(String(init?.body));
      memory = {
        ...memory,
        status:
          body.archived === undefined
            ? memory.status
            : body.archived
              ? 'ARCHIVED'
              : 'ACTIVE',
        version: memory.version + 1,
        userImportance: body.userImportance ?? memory.userImportance,
      };
      return response(memory);
    }
    if (path === '/memories/m1' && method === 'DELETE')
      return response(null, 204);
    if (path === '/memories/m1') return response(memory);
    if (path.endsWith('/corrections')) {
      const body = JSON.parse(String(init?.body));
      memory = {
        ...memory,
        version: 2,
        activeVersion: {
          ...version,
          ...body,
          version: 2,
          authorKind: 'USER_CORRECTION',
        },
      };
      return response(memory, 201);
    }
    throw Error(`Unexpected request ${method} ${path}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
});
async function select() {
  fireEvent.click(
    await screen.findByRole('button', { name: /FACT.*I enjoy tea/ }),
  );
  await screen.findByRole('button', { name: 'Correct Memory' });
}
it('shows current representation, manual provenance and immutable history', async () => {
  render(<Memories />);
  await select();
  expect(screen.getByRole('heading', { name: 'Version history' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'View provenance' }));
  expect(await screen.findByText('Explicitly added by you')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Delete version/ })).toBeNull();
});
it('manual Add and correction use CSRF, stable mutation keys and resource versions', async () => {
  render(<Memories />);
  await screen.findByText('I enjoy tea');
  fireEvent.click(screen.getByRole('button', { name: 'Add Memory' }));
  fireEvent.change(screen.getByLabelText('Memory content'), {
    target: { value: 'My new fixture' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save Memory' }));
  await screen.findByRole('button', { name: 'Correct Memory' });
  const create = fetchMock.mock.calls.find(
    ([url, init]) =>
      String(url).endsWith('/memories') && init?.method === 'POST',
  );
  expect(create?.[1].headers['X-CSRF-Token']).toBe('csrf-test');
  expect(create?.[1].headers['Idempotency-Key']).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Correct Memory' }));
  fireEvent.change(screen.getByLabelText('Memory content'), {
    target: { value: 'Corrected fixture' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save Memory' }));
  await screen.findByText('Version 2 · FACT');
  const correction = fetchMock.mock.calls.find(([url]) =>
    String(url).endsWith('/corrections'),
  );
  expect(correction?.[1].headers['X-Resource-Version']).toBe('1');
});
it('archive restores explicitly and superseded history has no restore action', async () => {
  render(<Memories />);
  await select();
  fireEvent.click(screen.getByRole('button', { name: 'Archive Memory' }));
  await screen.findByRole('button', { name: 'Restore Memory' });
  fireEvent.click(screen.getByRole('button', { name: 'Restore Memory' }));
  await screen.findByRole('button', { name: 'Archive Memory' });
  memory = { ...memory, status: 'SUPERSEDED' };
  fireEvent.click(screen.getByRole('button', { name: 'Reload Memory' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Archive Memory' })).toBeNull(),
  );
  expect(screen.queryByRole('button', { name: 'Restore Memory' })).toBeNull();
});
it('permanent deletion requires confirmation and sends the resource version', async () => {
  render(<Memories />);
  await select();
  fireEvent.click(screen.getByRole('button', { name: 'Delete Memory' }));
  await screen.findByRole('dialog');
  expect(
    fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE'),
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.some(
        ([, init]) =>
          init?.method === 'DELETE' &&
          init.headers['X-Resource-Version'] === '1',
      ),
    ).toBe(true),
  );
});
it('failed processing retry uses both headers and transitions to pending', async () => {
  render(<MemoryProcessing messageId="msg" initial={processing} />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Retry Memory Processing' }),
  );
  await screen.findByText('Memory processing: pending');
  const call = fetchMock.mock.calls.find(([url]) =>
    String(url).endsWith('/retry'),
  );
  expect(call?.[1].headers['X-Resource-Version']).toBe('2');
  expect(call?.[1].headers['Idempotency-Key']).toBeTruthy();
});
it('expired authentication clears personal Memory views', async () => {
  fetchMock.mockImplementation(async () =>
    response({ code: 'UNAUTHORIZED', detail: 'Sign in' }, 401),
  );
  render(<Memories />);
  await screen.findByText('Back to Chat');
  expect(screen.queryByText('I enjoy tea')).toBeNull();
});
