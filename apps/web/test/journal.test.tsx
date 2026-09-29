import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Journal } from '../src/components/journal';
const date = '2026-09-27T12:00:00.000Z';
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    },
  });
});
const entry = {
  id: 'entry',
  version: 1,
  createdAt: date,
  updatedAt: date,
  currentVersion: {
    id: 'v1',
    ordinal: 1,
    entryDate: '2026-09-27',
    title: 'Tea notes',
    body: 'I prefer **tea**',
    tags: ['Tea'],
    createdAt: date,
  },
  processing: null,
};
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const page = (data: unknown[]) => ({ data, page: { nextCursor: null } });
function setup(
  extra?: (path: string, init?: RequestInit) => Response | undefined,
) {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const custom = extra?.(path, init);
    if (custom) return custom;
    if (path.endsWith('/users/me'))
      return response({ timezone: 'Asia/Manila' });
    if (path.endsWith('/auth/csrf')) return response({ csrfToken: 'csrf' });
    if (path.includes('/journal-entries?')) return response(page([entry]));
    if (path.endsWith('/versions')) {
      const { body: _body, ...summary } = entry.currentVersion;
      void _body;
      return response(page([summary]));
    }
    if (path.endsWith('/versions/v1')) return response(entry.currentVersion);
    return response(entry);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});
it('Journal only saves explicitly and keeps accepted Markdown and tags in a creation request', async () => {
  const fetch = setup();
  render(<Journal />);
  await screen.findByRole('button', { name: /Tea notes/ });
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  fireEvent.change(screen.getByLabelText('Body'), {
    target: { value: '  **reflection**\n' },
  });
  fireEvent.change(screen.getByLabelText(/Tags \(one/), {
    target: { value: ' Tea \nTEA' },
  });
  expect(fetch.mock.calls.filter((c) => c[1]?.method === 'POST')).toHaveLength(
    0,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Journal saved. Memory processing runs separately.');
  const call = fetch.mock.calls.find((c) => c[1]?.method === 'POST')!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({
    title: '',
    body: '  **reflection**\n',
    tags: ['Tea'],
  });
  expect(
    (call[1]!.headers as Record<string, string>)['Idempotency-Key'],
  ).toBeTruthy();
  expect(window.localStorage.length).toBe(0);
});
it('Journal history loads bodies lazily and renders them safely', async () => {
  const fetch = setup((path) =>
    path.endsWith('/versions/v1')
      ? response({
          ...entry.currentVersion,
          body: '<script>bad()</script> [unsafe](javascript:bad())',
        })
      : undefined,
  );
  const { container } = render(<Journal />);
  fireEvent.click(await screen.findByRole('button', { name: /Tea notes/ }));
  await screen.findByRole('button', { name: 'Edit' });
  fireEvent.click(screen.getByRole('button', { name: 'Version history' }));
  fireEvent.click(await screen.findByRole('button', { name: /Version 1 ·/ }));
  await screen.findByText('Read-only saved snapshot');
  expect(
    fetch.mock.calls.some((c) => String(c[0]).endsWith('/versions/v1')),
  ).toBe(true);
  expect(container.querySelector('script')).toBeNull();
  expect(container.querySelector('[href^="javascript:"]')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Revert' })).toBeNull();
});
it('Journal stale-save errors preserve the draft and require explicit discard/reload', async () => {
  setup((_, init) =>
    init?.method === 'PATCH'
      ? response(
          { code: 'STALE_VERSION', detail: 'Reload before retrying.' },
          409,
        )
      : undefined,
  );
  render(<Journal />);
  fireEvent.click(await screen.findByRole('button', { name: /Tea notes/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Body'), {
    target: { value: 'Unsent draft' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Reload before retrying.');
  expect(screen.getByLabelText('Body')).toHaveValue('Unsent draft');
  expect(
    screen.getByRole('button', { name: 'Discard draft and reload' }),
  ).toBeInTheDocument();
});
it('Journal dirty draft cancellation warns and preserves draft when declined', async () => {
  setup();
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<Journal />);
  await screen.findByRole('button', { name: /Tea notes/ });
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  fireEvent.change(screen.getByLabelText('Body'), {
    target: { value: 'Unsaved' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(window.confirm).toHaveBeenCalled();
  expect(screen.getByLabelText('Body')).toHaveValue('Unsaved');
});
it('Journal deletion requires confirmation and current resource version', async () => {
  const fetch = setup((_, init) =>
    init?.method === 'DELETE' ? new Response(null, { status: 204 }) : undefined,
  );
  render(<Journal />);
  fireEvent.click(await screen.findByRole('button', { name: /Tea notes/ }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Delete permanently' }),
  );
  expect(fetch.mock.calls.some((c) => c[1]?.method === 'DELETE')).toBe(false);
  fireEvent.click(
    screen.getByRole('button', { name: 'Delete entry and versions' }),
  );
  await waitFor(() =>
    expect(fetch.mock.calls.some((c) => c[1]?.method === 'DELETE')).toBe(true),
  );
  const call = fetch.mock.calls.find((c) => c[1]?.method === 'DELETE')!;
  expect(
    (call[1]!.headers as Record<string, string>)['X-Resource-Version'],
  ).toBe('1');
});
it('Journal failed processing Retry uses current saved version and processing token', async () => {
  const fetch = setup((path) =>
    path.endsWith('/journal-entries/entry')
      ? response({
          ...entry,
          processing: {
            status: 'FAILED',
            version: 7,
            candidateCount: null,
            retryAvailableAt: date,
          },
        })
      : path.endsWith('/retry')
        ? response({
            processing: {
              status: 'COMPLETED',
              version: 8,
              candidateCount: 0,
              retryAvailableAt: null,
            },
          })
        : undefined,
  );
  render(<Journal />);
  fireEvent.click(await screen.findByRole('button', { name: /Tea notes/ }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Retry Memory Processing' }),
  );
  await screen.findByText('Memory processing: completed');
  const call = fetch.mock.calls.find((c) =>
    String(c[0]).endsWith('/versions/v1/memory-processing/retry'),
  )!;
  expect(
    (call[1]!.headers as Record<string, string>)['X-Resource-Version'],
  ).toBe('7');
});
