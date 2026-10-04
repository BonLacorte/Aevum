import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Search } from '../src/components/search';
import { Today } from '../src/components/today';
import { Timeline } from '../src/components/timeline';
import { Sources } from '../src/components/sources';
const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => navigation }));
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const time = '2026-09-27T18:00:00.000Z';
const hit = {
  kind: 'GOAL',
  id: 'g',
  title: 'Cycling plan',
  snippet: '<script>untrusted()</script>',
  status: 'ACTIVE',
  role: null,
  archived: null,
  createdAt: time,
  updatedAt: time,
  targetDate: '2027-01-01',
  href: '/goals?goal=g',
};
const results = (data: unknown[], cursor: string | null = null) => ({
  data,
  page: { nextCursor: cursor },
  retrieval: { status: 'COMPLETED', mode: 'LEXICAL_ONLY' },
  notice: null,
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it('Journal Search exposes the type, current tags/date and canonical link without unsupported status filters', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      response(
        String(input).includes('/users/me')
          ? { timezone: 'UTC' }
          : results([
              {
                ...hit,
                kind: 'JOURNAL',
                title: null,
                entryDate: '2020-02-03',
                tags: ['Reflection'],
                href: '/journal?entry=j',
              },
            ]),
      ),
    ),
  );
  render(<Search />);
  fireEvent.change(screen.getByLabelText('Result type'), {
    target: { value: 'JOURNAL' },
  });
  expect(screen.queryByLabelText('Status')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search your context'), {
    target: { value: 'lavender' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  expect(
    await screen.findByRole('link', { name: 'Untitled Journal entry' }),
  ).toHaveAttribute('href', '/journal?entry=j');
  expect(screen.getByText(/2020-02-03.*Reflection/)).toBeInTheDocument();
});
it('Today offers explicit Journal navigation and renders a safe date-only preview', async () => {
  const fetch = vi.fn(async () =>
    response({
      timezone: 'UTC',
      localDate: '2026-01-01',
      goals: [],
      projects: [],
      recentJournal: [
        {
          id: 'j',
          title: 'Quiet writing',
          entryDate: '2020-02-03',
          preview: '<script>literal</script>',
          href: '/journal?entry=j',
        },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<Today />);
  expect(
    await screen.findByRole('link', { name: 'Quiet writing' }),
  ).toHaveAttribute('href', '/journal?entry=j');
  expect(
    screen.getByRole('link', { name: 'Write in Journal' }),
  ).toHaveAttribute('href', '/journal?new=1');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(container.querySelector('script')).toBeNull();
});
it('Journal Timeline renders entryDate without inventing a time or lifecycle', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      response({
        timezone: 'Pacific/Honolulu',
        page: { nextCursor: null },
        data: [
          {
            key: 'JOURNAL:j:ENTRY',
            id: 'j',
            kind: 'JOURNAL',
            event: 'ENTRY',
            precision: 'DATE',
            occurredAt: null,
            entryDate: '2020-02-03',
            title: null,
            href: '/journal?entry=j',
          },
        ],
      }),
    ),
  );
  const { container } = render(<Timeline />);
  await screen.findByText('Untitled entry');
  expect(container.querySelector('time')).toHaveTextContent('2020-02-03');
  expect(screen.queryByText(/Current status:/)).not.toBeInTheDocument();
});
it('Journal Sources disclose partial exact snapshots, changed material and both current/version links', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      response({
        data: [
          {
            kind: 'JOURNAL',
            label: 'E1',
            journalEntryId: 'j',
            journalEntryVersionId: 'v',
            journalPartial: true,
            changedSinceResponse: true,
            journalSnapshot: {
              kind: 'JOURNAL',
              title: 'Original writing',
              entryDate: '2020-02-03',
              body: '**Exact** <script>bad()</script>',
              partial: true,
            },
            createdAt: time,
          },
        ],
      }),
    ),
  );
  const { container } = render(
    <Sources
      message={{
        id: 'a',
        conversationId: 'c',
        role: 'ASSISTANT',
        content: 'answer',
        sequence: '2',
        createdAt: time,
        sourceCount: 1,
      }}
      timezone="UTC"
      locale="en-US"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sources (1)' }));
  await screen.findByText(/Partial excerpt/);
  expect(
    screen.getByRole('link', { name: 'Open exact Journal version' }),
  ).toHaveAttribute('href', '/journal?entry=j&version=v');
  expect(
    screen.getByRole('link', { name: 'Open current Journal entry' }),
  ).toHaveAttribute('href', '/journal?entry=j');
  expect(container.querySelector('script')).toBeNull();
  expect(screen.getByText(/Changed since this response/)).toBeInTheDocument();
});
it('Search is explicit, renders plaintext and uses canonical links without query persistence', async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) =>
    response(
      String(input).includes('/users/me')
        ? { timezone: 'Asia/Manila' }
        : results([hit]),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<Search />);
  fireEvent.change(screen.getByLabelText('Search your context'), {
    target: { value: 'cycling' },
  });
  expect(
    fetch.mock.calls.filter((c) => String(c[0]).includes('/search?')),
  ).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  expect(
    await screen.findByRole('link', { name: 'Cycling plan' }),
  ).toHaveAttribute('href', '/goals?goal=g');
  expect(container.querySelector('script')).toBeNull();
  expect(window.location.search).toBe('');
});
it('Search filters discard late pagination and a changed query requires explicit submit', async () => {
  let release!: (r: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/users/me')) return response({ timezone: 'UTC' });
      if (url.includes('cursor='))
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      return response(
        url.includes('sourceTypes=PROJECT')
          ? results([
              { ...hit, kind: 'PROJECT', id: 'p', title: 'New project' },
            ])
          : results([hit], 'next'),
      );
    }),
  );
  render(<Search />);
  fireEvent.change(screen.getByLabelText('Search your context'), {
    target: { value: 'cycling' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await screen.findByText('Cycling plan');
  fireEvent.click(screen.getByRole('button', { name: 'Load more matches' }));
  fireEvent.change(screen.getByLabelText('Result type'), {
    target: { value: 'PROJECT' },
  });
  await screen.findByText('New project');
  await act(async () =>
    release(response(results([{ ...hit, id: 'late', title: 'Stale page' }]))),
  );
  expect(screen.queryByText('Stale page')).not.toBeInTheDocument();
});
it('Search distinguishes degraded results, empty results and request failures', async () => {
  let state = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes('/users/me')
        ? response({ timezone: 'UTC' })
        : state++ === 0
          ? response({
              ...results([]),
              retrieval: { mode: 'LEXICAL_ONLY', status: 'DEGRADED' },
            })
          : response(
              { code: 'INVALID_CURSOR', detail: 'Run a fresh Search.' },
              422,
            ),
    ),
  );
  render(<Search />);
  fireEvent.change(screen.getByLabelText('Search your context'), {
    target: { value: 'nothing' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await screen.findByText(/No matching results/);
  expect(
    screen.getByText(/Semantic search is unavailable/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Run a fresh Search.',
  );
});
it('Today only reads on load and Quick Capture explicitly creates a Chat with CSRF/idempotency', async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    return response(
      url.endsWith('/today')
        ? {
            timezone: 'Asia/Manila',
            localDate: '2026-09-28',
            goals: [],
            projects: [],
          }
        : url.endsWith('/auth/csrf')
          ? { csrfToken: 'fake-csrf' }
          : { id: 'new-thread' },
    );
  });
  vi.stubGlobal('fetch', fetch);
  render(<Today />);
  await screen.findByText(/No active Goals/);
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Start a new Chat' }));
  await waitFor(() =>
    expect(navigation.push).toHaveBeenCalledWith('/?conversation=new-thread'),
  );
  expect(fetch).toHaveBeenCalledTimes(3);
});
it('Timeline labels current status on creation without inventing earlier transitions', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      response({
        timezone: 'Asia/Manila',
        page: { nextCursor: null },
        data: [
          {
            key: 'GOAL:g:CREATED',
            id: 'g',
            kind: 'GOAL',
            event: 'CREATED',
            title: 'Surviving goal',
            currentStatus: 'COMPLETED',
            occurredAt: time,
            href: '/goals?goal=g',
          },
        ],
      }),
    ),
  );
  render(<Timeline />);
  await screen.findByText('Surviving goal');
  expect(screen.getByText(/not a complete history/)).toBeInTheDocument();
  expect(screen.getByText('Current status: COMPLETED')).toBeInTheDocument();
  expect(screen.queryByText('Status set to COMPLETED')).not.toBeInTheDocument();
});
it('Goal Sources show stored snapshot and changed-since-response warning with current navigation', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      response({
        data: [
          {
            kind: 'GOAL',
            label: 'E1',
            text: 'snapshot',
            createdAt: time,
            goalId: 'g',
            resourceVersion: 1,
            currentResourceVersion: 2,
            changedSinceResponse: true,
            snapshot: {
              title: 'Original goal',
              description: '**Exact** old description',
              status: 'ACTIVE',
              targetDate: '2027-01-01',
            },
          },
        ],
      }),
    ),
  );
  render(
    <Sources
      message={{
        id: 'a',
        conversationId: 'c',
        role: 'ASSISTANT',
        content: 'Answer',
        sequence: '2',
        createdAt: time,
        sourceCount: 1,
      }}
      timezone="UTC"
      locale="en-US"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sources (1)' }));
  await screen.findByText(/Original goal/);
  expect(screen.getByText(/changed since this response/i)).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Open current Goal' }),
  ).toHaveAttribute('href', '/goals?goal=g');
});
