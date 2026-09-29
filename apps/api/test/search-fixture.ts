import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import {
  ENVIRONMENT,
  readEnvironment,
  type Environment,
} from '../src/config/environment';
import { configureApp } from '../src/configure-app';
import {
  SEARCH_ENV,
  readSearchEnvironment,
  type SearchEnvironment,
} from '../src/search/config';
import { MEMORY_ENV, readMemoryEnvironment } from '../src/memory/config';
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from '../src/search/provider';
import { PrismaService } from '../src/database/prisma.service';
import { UnitOfWork } from '../src/database/unit-of-work';
import { SearchIndexer } from '../src/search/indexer';
import { SearchWorker } from '../src/search/worker';
import { RetrievalService } from '../src/search/retrieval';
import { CoreService } from '../src/core/core.service';
import { MemoryService } from '../src/memory/memory.service';
import { FakeEmbeddingProvider } from './fake-embedding-provider';
import type { AuthContext } from '../src/auth/auth-context';
import { AI_PROVIDER, type AIProvider } from '../src/generation/ai-provider';
import { FakeAIProvider } from './fake-ai-provider';
import { GoalsProjectsService } from '../src/goals-projects/service';
import { FakeMemoryProvider } from './fake-memory-provider';
import {
  MEMORY_EXTRACTION_PROVIDER,
  MEMORY_RECONCILIATION_PROVIDER,
} from '../src/memory/provider';
import { JournalService } from '../src/journal/service';

export async function searchFixture(
  override: Partial<SearchEnvironment> = {},
  provider: EmbeddingProvider = new FakeEmbeddingProvider(),
  chatProvider: AIProvider = new FakeAIProvider(),
  settings: Partial<Environment> = {},
  memoryProvider = new FakeMemoryProvider(),
) {
  const environment = {
    ...readEnvironment({
      ...process.env,
      NODE_ENV: 'test',
      OPENAI_API_KEY: '',
      AUTH_SECRET: 'ab'.repeat(32),
    }),
    ...settings,
  };
  assert.match(new URL(environment.databaseUrl).pathname, /_test$/);
  const env = {
    ...readSearchEnvironment({ NODE_ENV: 'test' }),
    unavailable: undefined,
    ...override,
  };
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue(environment)
    .overrideProvider(MEMORY_ENV)
    .useValue(readMemoryEnvironment({ NODE_ENV: 'test' }))
    .overrideProvider(SEARCH_ENV)
    .useValue(env)
    .overrideProvider(EMBEDDING_PROVIDER)
    .useValue(provider)
    .overrideProvider(AI_PROVIDER)
    .useValue(chatProvider)
    .overrideProvider(MEMORY_EXTRACTION_PROVIDER)
    .useValue(memoryProvider)
    .overrideProvider(MEMORY_RECONCILIATION_PROVIDER)
    .useValue(memoryProvider)
    .compile();
  const app = mod.createNestApplication({ logger: false });
  configureApp(app, environment);
  await app.init();
  const db = app.get(PrismaService),
    uow = app.get(UnitOfWork),
    worker = app.get(SearchWorker),
    mem = app.get(MemoryService),
    core = app.get(CoreService),
    goals = app.get(GoalsProjectsService);
  const owners: AuthContext[] = [];
  async function owner() {
    const u = await db.user.create({
      data: { email: `${randomUUID()}@example.test` },
    });
    const s = await db.session.create({
      data: {
        userId: u.id,
        tokenHash: randomUUID().replaceAll('-', '').repeat(2),
        expiresAt: new Date(Date.now() + 86400000),
        absoluteExpiresAt: new Date(Date.now() + 86400000),
      },
    });
    const auth = {
      userId: u.id,
      sessionId: s.id,
      tokenHash: s.tokenHash,
      csrfToken: '',
    };
    owners.push(auth);
    return auth;
  }
  async function drain(userId: string) {
    for (let i = 0; i < 500; i++) {
      const job = await worker.claim(userId);
      if (!job) return;
      await worker.process(job);
    }
    throw new Error('Fixture worker drain exceeded its bound.');
  }
  async function memory(auth: AuthContext, content: string) {
    return mem.create(auth, { type: 'PREFERENCE', content }, randomUUID());
  }
  async function message(
    auth: AuthContext,
    content: string,
    role: 'USER' | 'ASSISTANT' = 'USER',
  ) {
    const conversation = await core.createConversation(auth, {}, randomUUID());
    if (role === 'USER')
      return core.createMessage(
        auth,
        conversation.id,
        { content },
        randomUUID(),
      );
    const { enqueueReindex } = await import('../src/search/scheduling.js');
    return uow.run(auth, async (tx) => {
      const m = await tx.message.create({
        data: {
          userId: auth.userId,
          conversationId: conversation.id,
          role,
          content,
          sequence: 1,
        },
      });
      await enqueueReindex(tx, auth.userId, { messageId: m.id, role });
      return m;
    });
  }
  async function close() {
    for (const auth of owners) {
      for (const e of await db.journalEntry.findMany({
        where: { userId: auth.userId },
      }))
        await app.get(JournalService).remove(auth, e.id, String(e.version));
      for (const p of await db.project.findMany({
        where: { userId: auth.userId },
      }))
        await goals.removeProject(auth, p.id, String(p.version));
      for (const g of await db.goal.findMany({
        where: { userId: auth.userId },
      }))
        await goals.removeGoal(auth, g.id, String(g.version));
      for (const c of await db.conversation.findMany({
        where: { userId: auth.userId },
      }))
        await core.deleteConversation(auth, c.id, String(c.version));
      for (const m of await db.memory.findMany({
        where: { userId: auth.userId },
      }))
        await mem.remove(auth, m.id, String(m.version));
      await db.idempotencyRecord.deleteMany({ where: { userId: auth.userId } });
      await db.job.deleteMany({ where: { userId: auth.userId } });
      await db.session.deleteMany({ where: { userId: auth.userId } });
      await db.user.delete({ where: { id: auth.userId } });
    }
    await app.close();
  }
  return {
    app,
    db,
    uow,
    env,
    worker,
    mem,
    core,
    goals,
    provider,
    owner,
    drain,
    memory,
    message,
    close,
    indexer: app.get(SearchIndexer),
    retrieval: app.get(RetrievalService),
  };
}
