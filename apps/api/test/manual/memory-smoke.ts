/** Explicit manual entry point. Never included by automated test globs. */
import 'reflect-metadata';
import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from '../../src/app.module';
import { ENVIRONMENT, readEnvironment } from '../../src/config/environment';
import { MEMORY_ENV, readMemoryEnvironment } from '../../src/memory/config';
import {
  MEMORY_EXTRACTION_PROVIDER,
  MEMORY_RECONCILIATION_PROVIDER,
  OpenAIMemoryProvider,
  type MemoryProviderRequest,
} from '../../src/memory/provider';
import { MemoryWorker } from '../../src/memory/worker';
import { MemoryService } from '../../src/memory/memory.service';
import { PrismaService } from '../../src/database/prisma.service';
import { configureApp } from '../../src/configure-app';
import { hash, token, csrfFor } from '../../src/http/crypto';
import type { AuthContext } from '../../src/auth/auth-context';
import { AI_PROVIDER } from '../../src/generation/ai-provider';
import { FakeAIProvider } from '../fake-ai-provider';
import { FakeMemoryProvider, candidate } from '../fake-memory-provider';
import type { MemoryView, Page } from '@aevum/shared';
import { validateCandidates, type Candidate } from '../../src/memory/domain';

config({ quiet: true });
const mode = process.argv[2];
assert.ok(
  mode === '--live' || mode === '--browser' || mode === '--cleanup-browser',
  'Choose explicit --live, --browser, or --cleanup-browser.',
);
const databaseUrl = process.env.TEST_DATABASE_URL;
assert.ok(
  databaseUrl &&
    databaseUrl !== process.env.DATABASE_URL &&
    /^\/[a-z0-9_]+_test$/.test(new URL(databaseUrl).pathname),
);
if (mode === '--live')
  assert.ok(
    process.env.OPENAI_API_KEY?.trim(),
    'Authorized development key is required.',
  );
const env = readEnvironment({
  ...process.env,
  DATABASE_URL: databaseUrl,
  NODE_ENV: 'test',
  OPENAI_API_KEY: '',
  WEB_ORIGIN: 'http://localhost:3000',
  PUBLIC_API_URL: 'http://localhost:3001',
});
const settings = {
  ...readMemoryEnvironment({
    ...process.env,
    NODE_ENV: 'development',
    OPENAI_API_KEY: mode === '--live' ? process.env.OPENAI_API_KEY : '',
    AEVUM_MEMORY_MAX_ATTEMPTS: '1',
  }),
  enabled: mode === '--browser',
};
const output = resolve('../../output/playwright'),
  authFile = resolve(output, 'phase3-auth.json'),
  budgetFile = resolve(output, 'phase3-smoke-budget.json');
let app: INestApplication | undefined,
  db: PrismaService,
  auth: AuthContext | undefined,
  cookie = '',
  base = '';
let budget = { jobs: 0, requests: 0 };
async function reserve(kind: 'jobs' | 'requests') {
  if (mode !== '--live') return;
  assert.ok(
    budget[kind] < (kind === 'jobs' ? 6 : 12),
    'Approved Phase 3 smoke limit reached.',
  );
  budget[kind]++;
  await writeFile(budgetFile, JSON.stringify(budget));
}
async function http(
  path: string,
  method = 'GET',
  body?: object,
  version?: number,
) {
  return fetch(`${base}/api/v1${path}`, {
    method,
    headers: {
      Cookie: cookie,
      Origin: env.webOrigin,
      'X-CSRF-Token': auth!.csrfToken,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
      ...(version ? { 'X-Resource-Version': String(version) } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
async function json<T>(
  path: string,
  method = 'GET',
  body?: object,
  version?: number,
): Promise<T> {
  const response = await http(path, method, body, version);
  assert.ok(
    response.ok,
    `${method} ${path.split('/')[1]} returned ${response.status}`,
  );
  return response.json() as Promise<T>;
}
async function source(content: string) {
  await reserve('jobs');
  const c = await json<{ id: string }>('/conversations', 'POST', {
    title: 'Phase 3 non-sensitive smoke',
  });
  const m = await json<{ id: string }>(
    `/conversations/${c.id}/messages`,
    'POST',
    { content },
  );
  return { conversationId: c.id, messageId: m.id };
}
async function processSource(content: string) {
  const s = await source(content);
  const worker = app!.get(MemoryWorker);
  const job = await worker.claim(auth!.userId);
  assert.ok(job, 'Smoke Job must be claimable.');
  const running = worker.process(job);
  assert.equal(
    (await http(`/messages/${s.messageId}/memory-processing`)).status,
    200,
  );
  assert.equal((await http('/users/me')).status, 200);
  await running;
  const result = await db!.job.findUniqueOrThrow({ where: { id: job.id } });
  console.log(
    JSON.stringify({
      check: 'live_memory_job',
      status: result.status,
      candidates: result.candidateCount,
      outcomes: result.outcomeSummary,
      model: result.model,
      errorCode: result.lastErrorCode,
    }),
  );
  assert.equal(
    result.status,
    'COMPLETED',
    'Memory smoke Job did not complete.',
  );
  return { ...s, result };
}
async function cleanup() {
  if (app) await app.get(MemoryWorker).beforeApplicationShutdown();
  if (db && auth) {
    const memories = await db.memory.findMany({
      where: { userId: auth.userId },
    });
    for (const m of memories) {
      const live = await db.memory.findUnique({ where: { id: m.id } });
      if (live)
        await app!.get(MemoryService).remove(auth, m.id, String(live.version));
    }
    const where = { userId: auth.userId };
    await db.idempotencyRecord.deleteMany({ where });
    await db.job.deleteMany({ where });
    await db.generationAttempt.deleteMany({ where });
    await db.message.deleteMany({ where });
    await db.conversation.deleteMany({ where });
    await db.session.deleteMany({ where });
    await db.user.delete({ where: { id: auth.userId } });
  }
  await app?.close();
  if (mode !== '--live') await rm(authFile, { force: true });
}
async function main() {
  await mkdir(output, { recursive: true });
  if (mode === '--live') {
    try {
      budget = JSON.parse(await readFile(budgetFile, 'utf8')) as typeof budget;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    assert.ok(
      Number.isInteger(budget.jobs) &&
        Number.isInteger(budget.requests) &&
        budget.jobs >= 0 &&
        budget.requests >= 0,
    );
  }
  const real = new OpenAIMemoryProvider(settings);
  const fake = new FakeMemoryProvider();
  fake.extraction = async (r) => {
    const text = (r.input as { target: { content: string } }).target.content;
    return {
      candidates: text.toLowerCase().includes('hello') ? [] : [candidate(text)],
    };
  };
  const provider = mode === '--live' ? real : fake;
  const guarded = {
    extract: async (r: MemoryProviderRequest, s: AbortSignal) => {
      await reserve('requests');
      const result = await provider.extract(r, s);
      if (mode === '--live') {
        const input = r.input as {
          target: { content: string; createdAt: string };
          timezone: string;
        };
        try {
          validateCandidates(
            result,
            input.target.content,
            new Date(input.target.createdAt),
            input.timezone,
            settings,
          );
        } catch {
          const candidates = (result as { candidates?: Candidate[] })
            .candidates;
          console.log(
            JSON.stringify({
              check: 'live_candidate_validation',
              candidates: candidates?.length ?? null,
              exactExcerpts: candidates?.every(
                (c) =>
                  c.sourceExcerpt === null ||
                  input.target.content.includes(c.sourceExcerpt),
              ),
              exactOffsets: candidates?.every(
                (c) =>
                  (c.sourceStart === null && c.sourceEnd === null) ||
                  [...input.target.content]
                    .slice(c.sourceStart!, c.sourceEnd!)
                    .join('') === c.sourceExcerpt,
              ),
              nullDates: candidates?.every(
                (c) => c.validFrom === null && c.validUntil === null,
              ),
              nullTemporal: candidates?.every(
                (c) =>
                  c.originalTemporalExpression === null &&
                  c.resolvedTemporalValue === null,
              ),
            }),
          );
        }
      }
      return result;
    },
    reconcile: async (r: MemoryProviderRequest, s: AbortSignal) => {
      await reserve('requests');
      return provider.reconcile(r, s);
    },
  };
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(env)
    .overrideProvider(MEMORY_ENV)
    .useValue(settings)
    .overrideProvider(MEMORY_EXTRACTION_PROVIDER)
    .useValue(guarded)
    .overrideProvider(MEMORY_RECONCILIATION_PROVIDER)
    .useValue(guarded)
    .overrideProvider(AI_PROVIDER)
    .useValue(new FakeAIProvider())
    .compile();
  app = mod.createNestApplication();
  app.enableShutdownHooks = () => app!;
  configureApp(app, env);
  await app.listen(mode === '--browser' ? 3001 : 0, '127.0.0.1');
  base = await app.getUrl();
  db = app.get(PrismaService);
  if (mode === '--cleanup-browser') {
    const state = JSON.parse(await readFile(authFile, 'utf8')) as {
      cookies: { name: string; value: string }[];
    };
    const raw = state.cookies.find((c) => c.name === 'aevum_session')?.value;
    assert.ok(raw);
    const session = await db.session.findUniqueOrThrow({
      where: { tokenHash: hash(raw) },
      include: { user: true },
    });
    assert.equal(session.user.displayName, 'Phase 3 smoke fixture');
    assert.match(session.user.email, /^phase3-[a-f0-9-]+@example\.test$/);
    auth = {
      userId: session.userId,
      sessionId: session.id,
      tokenHash: session.tokenHash,
      csrfToken: csrfFor(raw),
    };
    console.log('Verified disposable Phase 3 browser fixture; cleaning up.');
    return;
  }
  const user = await db.user.create({
    data: {
      email: `phase3-${randomUUID()}@example.test`,
      displayName: 'Phase 3 smoke fixture',
      timezone: 'Asia/Manila',
      locale: 'en-PH',
    },
  });
  const raw = token(),
    tokenHash = hash(raw);
  const session = await db.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 7200000),
      absoluteExpiresAt: new Date(Date.now() + 7200000),
    },
  });
  auth = {
    userId: user.id,
    sessionId: session.id,
    tokenHash,
    csrfToken: csrfFor(raw),
  };
  cookie = `aevum_session=${raw}`;
  if (mode === '--browser') {
    await json('/memories', 'POST', {
      type: 'PREFERENCE',
      content: 'I enjoy watercolor painting on quiet afternoons.',
    });
    await writeFile(
      authFile,
      JSON.stringify({
        cookies: [
          {
            name: 'aevum_session',
            value: raw,
            domain: 'localhost',
            path: '/',
            httpOnly: true,
            secure: false,
            sameSite: 'Lax',
            expires: Math.floor(Date.now() / 1000) + 7200,
          },
        ],
        origins: [],
      }),
    );
    console.log(
      'Phase 3 fake-provider browser fixture ready at localhost:3001. Auth state: output/playwright/phase3-auth.json. Send stop on stdin to clean up.',
    );
    await new Promise<void>((done) => {
      process.once('SIGINT', done);
      process.once('SIGTERM', done);
      process.stdin.resume();
      process.stdin.on('data', (data) => {
        if (String(data).trim() === 'stop') done();
      });
    });
    process.stdin.pause();
    return;
  }
  if (!process.argv.includes('--skip-verified-zero')) {
    const zero = await processSource('Hello.');
    assert.equal(zero.result.candidateCount, 0);
  }
  const one = await processSource('My favorite hobby is watercolor painting.');
  assert.equal(one.result.candidateCount, 1);
  const many = await processSource(
    'I prefer unsweetened green tea. I usually read paper novels on Sunday afternoons.',
  );
  assert.ok(many.result.candidateCount! >= 2);
  const supporting = await processSource(
    'Watercolor painting is still my favorite hobby.',
  );
  const list = await json<Page<MemoryView>>('/memories');
  assert.ok(list.data.length >= 3);
  const supported = await db.memoryVersion.findFirst({
    where: {
      userId: user.id,
      provenance: { some: { messageId: one.messageId } },
    },
    include: { provenance: true },
  });
  assert.ok(supported);
  assert.ok(
    supported.provenance.some((p) => p.messageId === supporting.messageId),
  );
  const manual = await json<MemoryView>('/memories', 'POST', {
    type: 'FACT',
    content: 'Manual smoke fixture',
    userImportance: 4,
  });
  const corrected = await json<MemoryView>(
    `/memories/${manual.id}/corrections`,
    'POST',
    {
      type: 'LEARNING',
      content: 'Explicit corrected smoke fixture',
      validFrom: '2026-09-24',
    },
    manual.version,
  );
  assert.equal(corrected.activeVersion.version, 2);
  const archived = await json<MemoryView>(
    `/memories/${manual.id}`,
    'PATCH',
    { archived: true, userImportance: 5 },
    corrected.version,
  );
  const restored = await json<MemoryView>(
    `/memories/${manual.id}`,
    'PATCH',
    { archived: false },
    archived.version,
  );
  assert.equal(restored.effectiveImportance, 5);
  assert.equal(
    (
      await http(
        `/memories/${manual.id}`,
        'DELETE',
        undefined,
        restored.version,
      )
    ).status,
    204,
  );
  assert.equal(
    (await http(`/messages/${one.messageId}`, 'DELETE')).status,
    204,
  );
  assert.ok(await db.memory.findUnique({ where: { id: supported.memoryId } }));
  assert.equal(
    (await http(`/messages/${supporting.messageId}`, 'DELETE')).status,
    204,
  );
  assert.equal(
    await db.memory.findUnique({ where: { id: supported.memoryId } }),
    null,
  );
  console.log(
    JSON.stringify({
      check: 'live_provenance_management_privacy',
      status: 'passed',
      budget,
    }),
  );
}
void main()
  .catch(() => {
    console.error(
      'Phase 3 manual smoke failed; inspect sanitized check results.',
    );
    process.exitCode = 1;
  })
  .finally(cleanup);
