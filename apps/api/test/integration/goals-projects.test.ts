import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENVIRONMENT, readEnvironment } from '../../src/config/environment';
import { configureApp } from '../../src/configure-app';
import { PrismaService } from '../../src/database/prisma.service';
import { GoalsProjectsService } from '../../src/goals-projects/service';
import { MemoryService } from '../../src/memory/memory.service';
import { CoreService } from '../../src/core/core.service';
import { UnitOfWork } from '../../src/database/unit-of-work';
import { token, hash, csrfFor } from '../../src/http/crypto';
import { Problem } from '../../src/http/problem';
import type { AuthContext } from '../../src/auth/auth-context';
import {
  MEMORY_EXTRACTION_PROVIDER,
  MEMORY_RECONCILIATION_PROVIDER,
} from '../../src/memory/provider';
import { MemoryWorker } from '../../src/memory/worker';
import {
  FakeMemoryProvider,
  candidate,
  decision,
} from '../fake-memory-provider';
const fake = new FakeMemoryProvider();
const env = readEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  OPENAI_API_KEY: '',
  AUTH_SECRET: 'ab'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
  PUBLIC_API_URL: 'http://localhost:3001',
});
let app: INestApplication,
  db: PrismaService,
  service: GoalsProjectsService,
  memories: MemoryService,
  core: CoreService,
  uow: UnitOfWork;
const users: string[] = [];
type Browser = { auth: AuthContext; cookie: string };
before(async () => {
  assert.match(new URL(env.databaseUrl).pathname, /_test$/);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(env)
    .overrideProvider(MEMORY_EXTRACTION_PROVIDER)
    .useValue(fake)
    .overrideProvider(MEMORY_RECONCILIATION_PROVIDER)
    .useValue(fake)
    .compile();
  app = module.createNestApplication();
  configureApp(app, env);
  await app.init();
  db = app.get(PrismaService);
  service = app.get(GoalsProjectsService);
  memories = app.get(MemoryService);
  core = app.get(CoreService);
  uow = app.get(UnitOfWork);
});
after(async () => {
  if (db) {
    for (const userId of users) {
      const auth = await db.session.findFirst({ where: { userId } });
      if (auth) {
        const context = {
          userId,
          sessionId: auth.id,
          tokenHash: auth.tokenHash,
          csrfToken: '',
        };
        for (const p of await db.project.findMany({ where: { userId } }))
          await service.removeProject(context, p.id, String(p.version));
        for (const g of await db.goal.findMany({ where: { userId } }))
          await service.removeGoal(context, g.id, String(g.version));
        for (const c of await db.conversation.findMany({ where: { userId } }))
          await core.deleteConversation(context, c.id, String(c.version));
        for (const m of await db.memory.findMany({ where: { userId } }))
          await memories.remove(context, m.id, String(m.version));
      }
      await db.idempotencyRecord.deleteMany({ where: { userId } });
      await db.session.deleteMany({ where: { userId } });
      await db.user.delete({ where: { id: userId } });
    }
  }
  await app?.close();
});
async function browser(): Promise<Browser> {
  const user = await db.user.create({
    data: { email: randomUUID() + '@example.test' },
  });
  users.push(user.id);
  const raw = token(),
    tokenHash = hash(raw),
    s = await db.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 86400000),
        absoluteExpiresAt: new Date(Date.now() + 86400000),
      },
    });
  return {
    auth: {
      userId: user.id,
      sessionId: s.id,
      tokenHash,
      csrfToken: csrfFor(raw),
    },
    cookie: 'aevum_session=' + raw,
  };
}
const problem = (status: number, code?: string) => (e: unknown) =>
  e instanceof Problem &&
  e.getStatus() === status &&
  (!code || (e.getResponse() as { code: string }).code === code);
const goal = (b: Browser, title = 'Fixture Goal') =>
  service.createGoal(b.auth, { title }, randomUUID());
const project = (b: Browser, goalId: string) =>
  service.createProject(
    b.auth,
    { title: 'Fixture Project', goalId },
    randomUUID(),
  );
function write(
  b: Browser,
  method: 'post' | 'patch' | 'put' | 'delete',
  path: string,
) {
  return request(app.getHttpServer())
    [method]('/api/v1' + path)
    .set('Cookie', b.cookie)
    .set('Origin', env.webOrigin)
    .set('X-CSRF-Token', b.auth.csrfToken);
}
test('strict API, owner-safe errors, Unicode/date limits, CORS PUT and OpenAPI', async () => {
  const a = await browser(),
    b = await browser(),
    g = await goal(a);
  await request(app.getHttpServer()).get('/api/v1/goals').expect(401);
  await write(a, 'post', '/goals')
    .send({ title: 'test', userId: b.auth.userId })
    .expect(422);
  await write(a, 'post', '/projects')
    .set('Idempotency-Key', randomUUID())
    .send({ title: 'no parent' })
    .expect(422);
  await write(a, 'post', '/projects')
    .set('Idempotency-Key', randomUUID())
    .send({ title: 'foreign', goalId: (await goal(b)).id })
    .expect(404);
  await write(b, 'patch', '/goals/' + g.id)
    .set('X-Resource-Version', '99')
    .send({ title: 'foreign' })
    .expect(404);
  await write(a, 'patch', '/goals/' + g.id)
    .send({ title: 'valid' })
    .expect(422);
  await write(a, 'patch', '/goals/' + g.id)
    .set('X-Resource-Version', '99')
    .send({ title: 'valid' })
    .expect(409);
  await request(app.getHttpServer())
    .put('/api/v1/goals/' + g.id + '/memories/' + randomUUID())
    .set('Cookie', a.cookie)
    .expect(403);
  for (const body of [
    { title: ' ' },
    { title: 'x', description: null },
    { title: 'x', targetDate: '2026-02-30' },
    { title: 'x', status: 'ARCHIVED' },
    { title: 'x', description: 'x'.repeat(20001) },
  ])
    await write(a, 'post', '/goals')
      .set('Idempotency-Key', randomUUID())
      .send(body)
      .expect(422);
  const unicode = await write(a, 'post', '/goals')
    .set('Idempotency-Key', randomUUID())
    .send({
      title: ' ' + '😀'.repeat(200) + ' ',
      description: '😀'.repeat(20000),
      targetDate: '2024-02-29',
    })
    .expect(201);
  assert.equal([...unicode.body.title].length, 200);
  assert.equal(unicode.body.targetDate, '2024-02-29');
  await write(a, 'post', '/goals')
    .set('Idempotency-Key', randomUUID())
    .send({ title: '😀'.repeat(201) })
    .expect(422);
  const pre = await request(app.getHttpServer())
    .options('/api/v1/goals/' + g.id + '/memories/' + randomUUID())
    .set('Origin', env.webOrigin)
    .set('Access-Control-Request-Method', 'PUT')
    .expect(204);
  assert.match(String(pre.headers['access-control-allow-methods']), /PUT/);
  const doc = (
    await request(app.getHttpServer()).get('/api/v1/openapi.json').expect(200)
  ).body;
  const put = doc.paths['/api/v1/goals/{id}/memories/{memoryId}'].put;
  assert.deepEqual(put.security, [{ session: [], csrf: [] }]);
  assert.ok(put.responses['204']);
  assert.deepEqual(doc.components.schemas.ProjectCreate.required, [
    'title',
    'goalId',
  ]);
  assert.ok(
    doc.paths['/api/v1/projects/{id}/memories'].get.responses['200'].content[
      'application/json'
    ].schema.properties.data.items.properties.linkedAt,
  );
});
test('concurrent create replay, original-parent receipt retirement and no Project side effects', async () => {
  const b = await browser(),
    g = await goal(b),
    other = await goal(b, 'Destination'),
    key = randomUUID();
  const body = { title: 'Original', goalId: g.id };
  const [p, replay] = await Promise.all([
    service.createProject(b.auth, body, key),
    service.createProject(b.auth, body, key),
  ]);
  assert.deepEqual(p, replay);
  await assert.rejects(
    service.createProject(b.auth, { ...body, title: 'Changed' }, key),
    problem(409, 'IDEMPOTENCY_CONFLICT'),
  );
  const moved = await service.patchProject(
    b.auth,
    p.id,
    { goalId: other.id },
    '1',
  );
  assert.deepEqual(await service.createProject(b.auth, body, key), p);
  await service.removeGoal(b.auth, g.id, '1');
  assert.deepEqual(
    await db.project.findUnique({ where: { id: p.id } }).then((x) => ({
      goalId: x!.goalId,
      version: x!.version,
      updatedAt: x!.updatedAt.toISOString(),
    })),
    { goalId: other.id, version: 2, updatedAt: moved.updatedAt },
  );
  await assert.rejects(service.createProject(b.auth, body, key), problem(404));
  const receipt = await db.idempotencyRecord.findFirstOrThrow({
    where: { userId: b.auth.userId, operation: 'projects:create' },
  });
  assert.equal(receipt.state, 'RETIRED');
  assert.equal(receipt.response, null);
  assert.equal(receipt.fingerprint, null);
  assert.equal(receipt.goalId, null);
  assert.equal(receipt.projectId, null);
  const freshKey = randomUUID(),
    p2 = await service.createProject(
      b.auth,
      { title: 'Delete me', goalId: other.id },
      freshKey,
    );
  await service.removeProject(b.auth, p2.id, '1');
  await assert.rejects(
    service.createProject(
      b.auth,
      { title: 'Delete me', goalId: other.id },
      freshKey,
    ),
    problem(404),
  );
  assert.equal((await service.getGoal(b.auth, other.id)).version, 1);
});
test('explicit statuses, status timestamps, archived status-only restore, stale deletes, no propagation', async () => {
  const b = await browser(),
    g = await goal(b),
    p = await project(b, g.id);
  const edited = await service.patchGoal(
    b.auth,
    g.id,
    { description: 'edit' },
    '1',
  );
  assert.equal(edited.statusChangedAt, g.statusChangedAt);
  for (const status of ['COMPLETED', 'ABANDONED', 'ACTIVE'] as const) {
    const current = await service.getGoal(b.auth, g.id);
    await service.patchGoal(b.auth, g.id, { status }, String(current.version));
    assert.equal((await service.getProject(b.auth, p.id)).status, 'ACTIVE');
  }
  let current: Awaited<ReturnType<GoalsProjectsService['patchProject']>> =
    await service.getProject(b.auth, p.id);
  for (const restore of ['ACTIVE', 'PAUSED', 'COMPLETED'] as const) {
    current = await service.patchProject(
      b.auth,
      p.id,
      { status: 'ARCHIVED' },
      String(current.version),
    );
    for (const body of [
      { title: 'no' },
      { description: 'no' },
      { goalId: g.id },
      { status: 'ACTIVE' as const, title: 'no' },
      { status: 'ARCHIVED' as const },
    ])
      await assert.rejects(
        service.patchProject(b.auth, p.id, body, String(current.version)),
        problem(409, 'PROJECT_ARCHIVED'),
      );
    const v = current.version;
    current = await service.patchProject(
      b.auth,
      p.id,
      { status: restore },
      String(v),
    );
    assert.equal(current.version, v + 1);
    assert.equal(current.status, restore);
  }
  await assert.rejects(
    service.removeProject(b.auth, p.id, '1'),
    problem(409, 'STALE_VERSION'),
  );
  await assert.rejects(
    service.removeGoal(
      b.auth,
      g.id,
      String((await service.getGoal(b.auth, g.id)).version),
    ),
    problem(409, 'GOAL_HAS_PROJECTS'),
  );
  current = await service.patchProject(
    b.auth,
    p.id,
    { status: 'ARCHIVED' },
    String(current.version),
  );
  await service.removeProject(b.auth, p.id, String(current.version));
  assert.equal((await service.getGoal(b.auth, g.id)).status, 'ACTIVE');
});
test('Memory memberships are independent idempotent sets and privacy cleanup bypasses archived read-only', async () => {
  const b = await browser(),
    foreign = await browser(),
    g = await goal(b),
    p = await project(b, g.id);
  const m = await memories.create(
    b.auth,
    {
      title: undefined,
      type: 'FACT',
      content: 'Synthetic related Memory',
    } as never,
    randomUUID(),
  );
  const original = await db.user.findUniqueOrThrow({
    where: { id: b.auth.userId },
  });
  await write(b, 'put', `/goals/${g.id}/memories/${m.id}`)
    .send({ userId: foreign.auth.userId })
    .expect(422);
  await write(b, 'put', `/goals/${g.id}/memories/${m.id}`).expect(204);
  await write(b, 'delete', `/goals/${g.id}/memories/${m.id}`).expect(204);
  await Promise.all([
    service.relation(b.auth, 'goals', g.id, m.id, true),
    service.relation(b.auth, 'goals', g.id, m.id, true),
  ]);
  await service.relation(b.auth, 'projects', p.id, m.id, true);
  assert.equal(
    await db.memoryGoalRelation.count({ where: { goalId: g.id } }),
    1,
  );
  assert.equal((await service.getGoal(b.auth, g.id)).version, 1);
  assert.equal((await service.getProject(b.auth, p.id)).version, 1);
  assert.equal(
    (await db.user.findUniqueOrThrow({ where: { id: b.auth.userId } }))
      .memoryRevision,
    original.memoryRevision,
  );
  assert.equal((await memories.get(b.auth, m.id)).version, m.version);
  await assert.rejects(
    service.relation(foreign.auth, 'goals', g.id, m.id, true),
    problem(404),
  );
  await service.relation(b.auth, 'goals', g.id, m.id, false);
  await service.relation(b.auth, 'goals', g.id, m.id, false);
  await service.relation(b.auth, 'goals', g.id, m.id, true);
  await service.patchProject(b.auth, p.id, { status: 'ARCHIVED' }, '1');
  await assert.rejects(
    service.relation(b.auth, 'projects', p.id, m.id, false),
    problem(409, 'PROJECT_ARCHIVED'),
  );
  const corrected = await memories.correct(
    b.auth,
    m.id,
    { type: 'FACT', content: 'Corrected synthetic Memory' },
    randomUUID(),
    '1',
  );
  assert.equal(
    (await service.related(b.auth, 'goals', g.id, {})).data[0]!.memory
      .activeVersion.content,
    'Corrected synthetic Memory',
  );
  await memories.remove(b.auth, m.id, String(corrected.version));
  assert.equal(
    await db.memoryProjectRelation.count({ where: { projectId: p.id } }),
    0,
  );
  assert.equal(
    await db.memoryGoalRelation.count({ where: { goalId: g.id } }),
    0,
  );
  assert.equal((await service.getProject(b.auth, p.id)).version, 2);
});
test('Goal nullable-date ordering, stable cursors, Project filters and relation pages', async () => {
  const b = await browser();
  for (const [title, date] of [
    ['undated', null],
    ['later', '2027-01-01'],
    ['earlier', '2026-01-01'],
    ['same', '2026-01-01'],
  ] as const)
    await service.createGoal(b.auth, { title, targetDate: date }, randomUUID());
  const full = await service.listGoals(b.auth, {}),
    ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await service.listGoals(b.auth, { limit: '1', cursor });
    ids.push(...page.data.map((g) => g.id));
    cursor = page.page.nextCursor ?? undefined;
  } while (cursor);
  assert.deepEqual(
    ids,
    full.data.map((g) => g.id),
  );
  assert.equal(full.data.at(-1)!.title, 'undated');
  const first = await service.listGoals(b.auth, { limit: '1' });
  await assert.rejects(
    service.listGoals(b.auth, {
      status: 'all',
      cursor: first.page.nextCursor!,
    }),
    problem(422, 'INVALID_CURSOR'),
  );
  const g = full.data[0]!;
  for (const status of ['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'] as const)
    await service.createProject(
      b.auth,
      { title: status, goalId: g.id, status },
      randomUUID(),
    );
  assert.equal((await service.listProjects(b.auth, {})).data.length, 2);
  assert.equal(
    (await service.listProjects(b.auth, { status: 'all', goalId: g.id })).data
      .length,
    4,
  );
  assert.equal(
    (await service.listProjects(b.auth, { status: 'archived', goalId: g.id }))
      .data.length,
    1,
  );
  for (let i = 0; i < 3; i++) {
    const m = await memories.create(
      b.auth,
      { type: 'FACT', content: 'Memory ' + i },
      randomUUID(),
    );
    await service.relation(b.auth, 'goals', g.id, m.id, true);
  }
  const page = await service.related(b.auth, 'goals', g.id, { limit: '2' });
  assert.equal(page.data.length, 2);
  assert.equal(
    (
      await service.related(b.auth, 'goals', g.id, {
        limit: '2',
        cursor: page.page.nextCursor!,
      })
    ).data.length,
    1,
  );
});
test('concurrent create/reassign/delete transactions never orphan or cascade Projects', async () => {
  const b = await browser(),
    g = await goal(b);
  const outcomes = await Promise.allSettled([
    project(b, g.id),
    service.removeGoal(b.auth, g.id, '1'),
  ]);
  assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1);
  if (outcomes[0]!.status === 'fulfilled')
    assert.equal((await service.getGoal(b.auth, g.id)).projectCount, 1);
  const source = await goal(b),
    dest = await goal(b),
    p = await project(b, source.id);
  const race = await Promise.allSettled([
    service.patchProject(b.auth, p.id, { goalId: dest.id }, '1'),
    service.removeGoal(b.auth, dest.id, '1'),
  ]);
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1);
  const surviving = await service.getProject(b.auth, p.id);
  assert.ok(await db.goal.findUnique({ where: { id: surviving.goalId } }));
  const next = await goal(b),
    next2 = await goal(b);
  const double = await Promise.allSettled([
    service.patchProject(
      b.auth,
      p.id,
      { goalId: next.id },
      String(surviving.version),
    ),
    service.patchProject(
      b.auth,
      p.id,
      { goalId: next2.id },
      String(surviving.version),
    ),
  ]);
  assert.equal(double.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(
    (await service.getProject(b.auth, p.id)).version,
    surviving.version + 1,
  );
  const now = await service.getProject(b.auth, p.id);
  const oldGoal = await service.getGoal(b.auth, now.goalId);
  const last = await Promise.allSettled([
    service.removeGoal(b.auth, oldGoal.id, String(oldGoal.version)),
    service.removeProject(b.auth, p.id, String(now.version)),
  ]);
  assert.equal(last[1]!.status, 'fulfilled');
  assert.equal(await db.project.count({ where: { id: p.id } }), 0);
});
test('database enforces required same-owner parents, relation uniqueness and text bounds', async () => {
  const a = await browser(),
    b = await browser(),
    g = await goal(a),
    other = await goal(b),
    m = await memories.create(
      a.auth,
      { type: 'FACT', content: 'Fixture' },
      randomUUID(),
    );
  await assert.rejects(
    db.project.create({
      data: { userId: a.auth.userId, goalId: other.id, title: 'cross owner' },
    }),
  );
  await assert.rejects(
    db.$executeRaw`INSERT INTO projects(id,user_id,goal_id,title,updated_at) VALUES(${randomUUID()}::uuid,${a.auth.userId}::uuid,NULL,'orphan',now())`,
  );
  await assert.rejects(
    db.goal.create({
      data: { userId: a.auth.userId, title: ' ', description: '' },
    }),
  );
  await assert.rejects(
    db.goal.create({
      data: {
        userId: a.auth.userId,
        title: 'ok',
        description: 'x'.repeat(20001),
      },
    }),
  );
  await assert.rejects(
    db.memoryGoalRelation.create({
      data: { userId: a.auth.userId, memoryId: m.id, goalId: other.id },
    }),
  );
  await db.memoryGoalRelation.create({
    data: { userId: a.auth.userId, memoryId: m.id, goalId: g.id },
  });
  await assert.rejects(
    db.memoryGoalRelation.create({
      data: { userId: a.auth.userId, memoryId: m.id, goalId: g.id },
    }),
  );
  const p = await project(a, g.id);
  await assert.rejects(db.goal.delete({ where: { id: g.id } }));
  assert.equal((await service.getProject(a.auth, p.id)).goalId, g.id);
});
test('relation/deletion race and transaction rollback preserve canonical privacy invariants', async () => {
  const b = await browser(),
    g = await goal(b),
    m = await memories.create(
      b.auth,
      { type: 'FACT', content: 'Race' },
      randomUUID(),
    );
  await Promise.allSettled([
    service.relation(b.auth, 'goals', g.id, m.id, true),
    memories.remove(b.auth, m.id, '1'),
  ]);
  assert.equal(await db.memory.count({ where: { id: m.id } }), 0);
  assert.equal(
    await db.memoryGoalRelation.count({ where: { memoryId: m.id } }),
    0,
  );
  const key = randomUUID();
  await assert.rejects(
    uow.run(b.auth, async (tx) => {
      await tx.goal.create({
        data: { title: 'Rolled back', userId: b.auth.userId },
      });
      throw new Error(key);
    }),
  );
  assert.equal(
    await db.goal.count({
      where: { userId: b.auth.userId, title: 'Rolled back' },
    }),
    0,
  );
  const before = [
    await db.job.count({ where: { userId: b.auth.userId } }),
    await db.searchDocument.count({ where: { userId: b.auth.userId } }),
  ];
  const p = await project(b, g.id);
  await service.patchProject(b.auth, p.id, { status: 'PAUSED' }, '1');
  assert.deepEqual(
    [
      await db.job.count({ where: { userId: b.auth.userId } }),
      await db.searchDocument.count({ where: { userId: b.auth.userId } }),
    ],
    before,
  );
});

test('source-driven Memory privacy removes relation rows, while supported corrected Memory keeps links', async () => {
  const b = await browser(),
    g = await goal(b),
    p = await project(b, g.id),
    worker = app.get(MemoryWorker);
  const c = await core.createConversation(b.auth, {}, randomUUID());
  async function extract(content: string) {
    const m = await core.createMessage(b.auth, c.id, { content }, randomUUID());
    fake.extraction = async () => ({ candidates: [candidate(content)] });
    fake.reconciliation = async () => ({ decisions: [decision(0)] });
    const job = await worker.claim(b.auth.userId);
    assert.ok(job);
    await worker.process(job);
    const memory = await db.memory.findFirstOrThrow({
      where: { userId: b.auth.userId, activeVersion: { content } },
    });
    return { m, memory };
  }
  const first = await extract('I prefer synthetic tea');
  await service.relation(b.auth, 'goals', g.id, first.memory.id, true);
  await service.relation(b.auth, 'projects', p.id, first.memory.id, true);
  await service.patchProject(b.auth, p.id, { status: 'ARCHIVED' }, '1');
  await core.deleteMessage(b.auth, first.m.id);
  assert.equal(await db.memory.count({ where: { id: first.memory.id } }), 0);
  assert.equal(
    await db.memoryGoalRelation.count({ where: { goalId: g.id } }),
    0,
  );
  assert.equal(
    await db.memoryProjectRelation.count({ where: { projectId: p.id } }),
    0,
  );
  const second = await extract('I enjoy synthetic walks');
  await service.relation(b.auth, 'goals', g.id, second.memory.id, true);
  await memories.correct(
    b.auth,
    second.memory.id,
    { type: 'FACT', content: 'My explicit correction' },
    randomUUID(),
    '1',
  );
  await core.deleteMessage(b.auth, second.m.id);
  assert.equal(
    await db.memoryVersion.count({ where: { memoryId: second.memory.id } }),
    1,
  );
  assert.equal(
    await db.memoryGoalRelation.count({
      where: { goalId: g.id, memoryId: second.memory.id },
    }),
    1,
  );
  await service.removeGoal(b.auth, g.id, '1').then(
    () => assert.fail('Project must block deletion'),
    (e) => assert.ok(problem(409, 'GOAL_HAS_PROJECTS')(e)),
  );
  await service.removeProject(b.auth, p.id, '2');
  await service.removeGoal(b.auth, g.id, '1');
  assert.equal(await db.memory.count({ where: { id: second.memory.id } }), 1);
});
