// Isolated fake-provider browser verification; deliberately no live mode.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile, access, unlink, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { searchFixture } from '../search-fixture';
import { token, hash } from '../../src/http/crypto';
import { FakeMemoryProvider, candidate } from '../fake-memory-provider';
import { MemoryFailure } from '../../src/memory/domain';
import { JournalService } from '../../src/journal/service';
import { GenerationService } from '../../src/generation/generation.service';
import { MemoryWorker } from '../../src/memory/worker';
let stage = 'configuration';
async function main() {
  const database = process.env.TEST_DATABASE_URL;
  assert.ok(
    database &&
      database !== process.env.DATABASE_URL &&
      new URL(database).pathname.endsWith('_test'),
  );
  process.env.DATABASE_URL = database;
  process.env.NODE_ENV = 'test';
  process.env.OPENAI_API_KEY = '';
  const fake = new FakeMemoryProvider();
  let failOnce = true;
  fake.extraction = async (r) => {
    const body = (r.input as { target: { content: string } }).target.content;
    if (body.includes('failure') && failOnce) {
      failOnce = false;
      throw new MemoryFailure('MEMORY_PROVIDER_UNAVAILABLE');
    }
    return {
      candidates: body.includes('I prefer tea')
        ? [candidate('I prefer tea')]
        : [],
    };
  };
  stage = 'application setup';
  const f = await searchFixture(
    { unavailable: 'EMBEDDINGS_DISABLED' },
    undefined,
    undefined,
    {
      webOrigin: 'http://localhost:3010',
      webOrigins: ['http://localhost:3010'],
      publicApiUrl: 'http://localhost:3011',
    },
    fake,
  );
  const dir = resolve('../../output/playwright'),
    authFile = resolve(dir, 'set22-browser-auth.json'),
    stop = resolve(dir, 'set22-browser-stop');
  await mkdir(dir, { recursive: true });
  assert.ok(
    !(await access(authFile).then(
      () => true,
      () => false,
    )),
    'Previous fixture must be cleaned first.',
  );
  stage = 'synthetic owner';
  const a = await f.owner(),
    raw = token();
  await f.db.session.update({
    where: { id: a.sessionId },
    data: { tokenHash: hash(raw) },
  });
  a.tokenHash = hash(raw);
  await f.db.user.update({
    where: { id: a.userId },
    data: { displayName: 'Journal validation', timezone: 'Asia/Manila' },
  });
  stage = 'synthetic Journal';
  await f.app.get(JournalService).create(
    a,
    {
      title: 'A quiet afternoon',
      body: 'I prefer tea.\n\nA **deliberate** moment.',
      entryDate: '2026-09-27',
      tags: ['Reflection'],
    },
    randomUUID(),
  );
  stage = 'synthetic retrieval';
  await f.app.get(JournalService).create(
    a,
    {
      title: 'Lavender reflection',
      body:
        '😀 A **lavender** afternoon.\n\n' +
        'A quiet moment in the garden. '.repeat(550),
      entryDate: '2020-04-05',
      tags: ['Reflection'],
    },
    randomUUID(),
  );
  await f.drain(a.userId);
  const message = await f.message(a, 'lavender'),
    gen = f.app.get(GenerationService),
    admission = await gen.admit(
      a,
      message.conversationId,
      message.id,
      randomUUID(),
    );
  await gen.run(
    a,
    admission,
    randomUUID(),
    new AbortController().signal,
    async () => {},
  );
  const attempt = await f.db.generationAttempt.findUniqueOrThrow({
    where: { id: admission.attempt.id },
  });
  assert.equal(attempt.status, 'COMPLETED');
  assert.ok(
    await f.db.generationEvidence.findFirst({
      where: { generationAttemptId: attempt.id, journalPartial: true },
    }),
  );
  await f.goals.createGoal(a, { title: 'Synthetic garden plan' }, randomUUID());
  stage = 'browser authentication';
  await writeFile(
    authFile,
    JSON.stringify({
      cookies: [
        {
          name: 'aevum_session',
          value: raw,
          domain: 'localhost',
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 3600,
          httpOnly: true,
          secure: false,
          sameSite: 'Lax',
        },
      ],
      origins: [],
    }),
  );
  stage = 'API listen';
  await f.app.listen(3011, 'localhost');
  console.log('Set22 fake API ready at localhost:3011.');
  let active = false;
  const worker = f.app.get(MemoryWorker);
  const timer = setInterval(() => {
    if (active) return;
    active = true;
    void (async () => {
      if (
        await access(stop).then(
          () => true,
          () => false,
        )
      ) {
        clearInterval(timer);
        await f.close();
        await unlink(authFile);
        await unlink(stop);
        console.log('Set22 synthetic fixture cleaned.');
        return;
      }
      const j = await worker.claim(a.userId);
      if (j) await worker.process(j);
      await f.drain(a.userId);
    })()
      .catch(() => console.error('Synthetic fixture operation failed.'))
      .finally(() => {
        active = false;
      });
  }, 500);
}
void main().catch((error: unknown) => {
  let diagnostic = error instanceof Error ? error.message : 'unknown';
  for (const value of Object.values(process.env))
    if (value && value.length >= 8)
      diagnostic = diagnostic.replaceAll(value, '[environment value]');
  diagnostic = diagnostic
    .replace(/postgres(?:ql)?:\/\/\S+/g, '[database URL]')
    .replace(/sk-[\w-]+/g, '[key]');
  console.error(diagnostic);
  console.error({
    failure: 'Set22 browser fixture failed',
    stage,
    kind: error instanceof Error ? error.name : 'unknown',
    code:
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : null,
  });
  process.exitCode = 1;
});
