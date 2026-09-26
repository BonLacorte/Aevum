import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { GoalsProjects } from '../src/components/goals-projects';
import type { GoalView, ProjectView, MemoryView } from '@aevum/shared';
const time = '2026-09-26T00:00:00.000Z';
let goal: GoalView, project: ProjectView, memory: MemoryView, linked: boolean;
let fetchMock: ReturnType<
  typeof vi.fn<
    (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  >
>;
const response = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const page = (data: unknown[]) =>
  response({ data, page: { nextCursor: null } });
beforeEach(() => {
  window.history.replaceState({}, '', '/');
  linked = false;
  goal = {
    id: 'g1',
    title: 'Learn a language',
    description: '**Daily practice**',
    status: 'ACTIVE',
    targetDate: '2027-01-01',
    version: 1,
    statusChangedAt: time,
    createdAt: time,
    updatedAt: time,
  };
  project = {
    id: 'p1',
    goalId: 'g1',
    goal: { id: 'g1', title: goal.title, status: 'ACTIVE' },
    title: 'Vocabulary practice',
    description: 'Small steps',
    status: 'ACTIVE',
    version: 1,
    statusChangedAt: time,
    createdAt: time,
    updatedAt: time,
  };
  memory = {
    id: 'm1',
    status: 'ARCHIVED',
    version: 1,
    userImportance: null,
    effectiveImportance: 3,
    supersededByMemoryId: null,
    createdAt: time,
    updatedAt: time,
    activeVersion: {
      id: 'v1',
      version: 1,
      type: 'FACT',
      content: 'I enjoy learning',
      aiImportance: 3,
      confidence: 1,
      validFrom: null,
      validUntil: null,
      authorKind: 'USER_CREATED',
      createdAt: time,
    },
  };
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input)),
      path = url.pathname.replace('/api/v1', ''),
      method = init?.method ?? 'GET';
    if (path === '/auth/csrf') return response({ csrfToken: 'csrf-test' });
    if (path === '/users/me') return response({ timezone: 'Pacific/Honolulu' });
    if (path.endsWith('/memories/m1')) {
      linked = method === 'PUT';
      return response(null, 204);
    }
    if (path.endsWith('/memories') && path !== '/memories')
      return page(linked ? [{ memory, linkedAt: time }] : []);
    if (path === '/memories') return page([memory]);
    if (path === '/goals' && method === 'GET') return page([goal]);
    if (path === '/projects' && method === 'GET') return page([project]);
    if (path === '/goals' && method === 'POST') {
      goal = { ...goal, ...JSON.parse(String(init?.body)) };
      return response(goal, 201);
    }
    if (path === '/projects' && method === 'POST') {
      project = { ...project, ...JSON.parse(String(init?.body)) };
      return response(project, 201);
    }
    if (path === '/goals/g1' && method === 'PATCH') {
      goal = {
        ...goal,
        ...JSON.parse(String(init?.body)),
        version: goal.version + 1,
      };
      return response(goal);
    }
    if (path === '/projects/p1' && method === 'PATCH') {
      project = {
        ...project,
        ...JSON.parse(String(init?.body)),
        version: project.version + 1,
      };
      return response(project);
    }
    if (method === 'DELETE') return response(null, 204);
    if (path === '/goals/g1') return response(goal);
    if (path === '/projects/p1') return response(project);
    throw Error(`Unexpected ${method} ${path}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
});
const calls = (method: string) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === method);
async function select(kind: 'Goal' | 'Project') {
  fireEvent.click(
    await screen.findByRole('button', {
      name:
        kind === 'Goal'
          ? /Learn a language active/
          : /Vocabulary practice active/,
    }),
  );
  await screen.findByRole('button', { name: 'Edit ' + kind });
}
it('Goal create/edit preserves calendar date and uses CSRF, create key and version', async () => {
  render(<GoalsProjects kind="goals" />);
  await select('Goal');
  expect(screen.getAllByRole('heading', { name: 'Projects' })).toHaveLength(1);
  expect(screen.getByText('Target date: 2027-01-01')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Create Goal' }));
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Another Goal' },
  });
  fireEvent.change(screen.getByLabelText('Target date'), {
    target: { value: '2028-02-29' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save Goal' }));
  await screen.findByRole('button', { name: 'Edit Goal' });
  expect(
    new Headers(calls('POST')[0]![1]?.headers).get('Idempotency-Key'),
  ).toBeTruthy();
  expect(new Headers(calls('POST')[0]![1]?.headers).get('X-CSRF-Token')).toBe(
    'csrf-test',
  );
  expect(JSON.parse(String(calls('POST')[0]![1]?.body)).targetDate).toBe(
    '2028-02-29',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit Goal' }));
  fireEvent.change(screen.getByLabelText('Target date'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save Goal' }));
  await waitFor(() => expect(calls('PATCH')).toHaveLength(1));
  expect(
    new Headers(calls('PATCH')[0]![1]?.headers).get('X-Resource-Version'),
  ).toBe('1');
  expect(JSON.parse(String(calls('PATCH')[0]![1]?.body)).targetDate).toBeNull();
});
it('Project creation requires a Goal and supports preselection from its Goal', async () => {
  window.history.replaceState({}, '', '/projects?create=1&goal=g1');
  render(<GoalsProjects kind="projects" />);
  await screen.findByRole('heading', { name: 'Create Project' });
  const form = screen
    .getByRole('button', { name: 'Save Project' })
    .closest('form')!;
  await waitFor(() =>
    expect(within(form).getByLabelText('Goal')).toHaveValue('g1'),
  );
  fireEvent.change(within(form).getByLabelText('Title'), {
    target: { value: 'Read daily' },
  });
  fireEvent.change(within(form).getByLabelText('Goal'), {
    target: { value: '' },
  });
  expect(screen.getByRole('button', { name: 'Save Project' })).toBeDisabled();
  fireEvent.change(within(form).getByLabelText('Goal'), {
    target: { value: 'g1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save Project' }));
  await screen.findByRole('button', { name: 'Edit Project' });
  expect(JSON.parse(String(calls('POST')[0]![1]?.body)).goalId).toBe('g1');
});
it('archived Project offers status-only restoration and no manual edits or relation changes', async () => {
  project.status = 'ARCHIVED';
  window.history.replaceState({}, '', '/projects?project=p1');
  render(<GoalsProjects kind="projects" />);
  await screen.findByText(/This Project is archived/);
  expect(screen.queryByRole('button', { name: 'Edit Project' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Link a Memory' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Restore to'), {
    target: { value: 'PAUSED' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Restore Project' }));
  await screen.findByRole('button', { name: 'Edit Project' });
  expect(JSON.parse(String(calls('PATCH')[0]![1]?.body))).toEqual({
    status: 'PAUSED',
  });
  expect(
    new Headers(calls('PATCH')[0]![1]?.headers).get('X-Resource-Version'),
  ).toBe('1');
});
it('Memory relation set operations use CSRF without version or receipt headers', async () => {
  render(<GoalsProjects kind="goals" />);
  await select('Goal');
  fireEvent.click(screen.getByRole('button', { name: 'Link a Memory' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Link Memory' }));
  await screen.findByRole('button', { name: 'Unlink Memory' });
  expect(new Headers(calls('PUT')[0]![1]?.headers).get('X-CSRF-Token')).toBe(
    'csrf-test',
  );
  expect(
    new Headers(calls('PUT')[0]![1]?.headers).get('X-Resource-Version'),
  ).toBeNull();
  expect(
    new Headers(calls('PUT')[0]![1]?.headers).get('Idempotency-Key'),
  ).toBeNull();
  expect(
    await screen.findByRole('link', { name: 'FACT · archived' }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Unlink Memory' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Unlink Memory' })).toBeNull(),
  );
  expect(
    new Headers(calls('DELETE')[0]![1]?.headers).get('X-Resource-Version'),
  ).toBeNull();
});
it('delete confirmation keeps focus on cancel and exposes blocked Goal deletion', async () => {
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((input, init) =>
    init?.method === 'DELETE'
      ? Promise.resolve(
          response(
            {
              code: 'GOAL_HAS_PROJECTS',
              detail:
                'Reassign or permanently delete all Projects before deleting this Goal.',
            },
            409,
          ),
        )
      : original(input, init),
  );
  render(<GoalsProjects kind="goals" />);
  await select('Goal');
  fireEvent.click(screen.getByRole('button', { name: 'Delete Goal' }));
  await screen.findByRole('dialog');
  expect(screen.getByRole('button', { name: 'Keep Goal' })).toHaveFocus();
  expect(calls('DELETE')).toHaveLength(0);
  fireEvent.click(
    screen.getByRole('button', { name: 'Permanently delete Goal' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Reassign or permanently delete',
  );
  expect(
    new Headers(calls('DELETE')[0]![1]?.headers).get('X-Resource-Version'),
  ).toBe('1');
});
it('stale edits show reload, and expired sessions remove personal views', async () => {
  render(<GoalsProjects kind="goals" />);
  await select('Goal');
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation((input, init) =>
    init?.method === 'PATCH'
      ? Promise.resolve(
          response(
            {
              code: 'STALE_VERSION',
              detail: 'The resource changed. Reload it before retrying.',
            },
            409,
          ),
        )
      : original(input, init),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Change status' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Reload it');
  fetchMock.mockImplementation(async () =>
    response({ code: 'UNAUTHORIZED', detail: 'Sign in' }, 401),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reload current state' }));
  await screen.findByText('Back to Chat');
  expect(screen.queryByText('Daily practice')).toBeNull();
});

it('late pagination results cannot repopulate a different status filter', async () => {
  const original = fetchMock.getMockImplementation()!;
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  fetchMock.mockImplementation((input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/api/v1/goals') {
      if (url.searchParams.has('cursor')) return pending;
      if (url.searchParams.get('status') === 'completed')
        return Promise.resolve(
          page([
            {
              ...goal,
              id: 'g2',
              title: 'Completed fixture',
              status: 'COMPLETED',
            },
          ]),
        );
      return Promise.resolve(
        response({ data: [goal], page: { nextCursor: 'page-2' } }),
      );
    }
    return original(input, init);
  });
  render(<GoalsProjects kind="goals" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Load more goals' }),
  );
  fireEvent.change(screen.getByLabelText('Status filter'), {
    target: { value: 'completed' },
  });
  await screen.findByRole('button', { name: /Completed fixture completed/ });
  await act(async () => {
    finish(page([{ ...goal, id: 'stale', title: 'Old active page' }]));
    await pending;
  });
  expect(screen.queryByRole('button', { name: /Old active page/ })).toBeNull();
  expect(
    screen.getByRole('button', { name: /Completed fixture completed/ }),
  ).toBeTruthy();
});
