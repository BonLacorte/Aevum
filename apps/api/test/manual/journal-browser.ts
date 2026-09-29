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
    authFile = resolve(dir, 'set21-browser-auth.json'),
    stop = resolve(dir, 'set21-browser-stop');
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
  console.log('Set21 fake API ready at localhost:3011.');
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
        console.log('Set21 synthetic fixture cleaned.');
        return;
      }
      const j = await worker.claim(a.userId);
      if (j) await worker.process(j);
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
    failure: 'Set21 browser fixture failed',
    stage,
    kind: error instanceof Error ? error.name : 'unknown',
    code:
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : null,
  });
  process.exitCode = 1;
});
