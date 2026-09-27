// Synthetic browser fixture. No live-provider mode exists.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile, access, unlink, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { searchFixture } from '../search-fixture';
import { token, hash } from '../../src/http/crypto';
import { GenerationService } from '../../src/generation/generation.service';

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
  const f = await searchFixture(
    { unavailable: 'EMBEDDINGS_DISABLED' },
    undefined,
    undefined,
    {
      webOrigin: 'http://localhost:3010',
      webOrigins: ['http://localhost:3010'],
      publicApiUrl: 'http://localhost:3011',
    },
  );
  const directory = resolve('../../output/playwright'),
    authFile = resolve(directory, 'set20-browser-auth.json'),
    stopFile = resolve(directory, 'set20-browser-stop');
  await mkdir(directory, { recursive: true });
  assert.ok(
    !(await access(authFile).then(
      () => true,
      () => false,
    )),
    'Clean the previous synthetic fixture before rerunning.',
  );
  const a = await f.owner(),
    raw = token();
  await f.db.session.update({
    where: { id: a.sessionId },
    data: { tokenHash: hash(raw) },
  });
  a.tokenHash = hash(raw);
  await f.db.user.update({
    where: { id: a.userId },
    data: { displayName: 'Set 20 validation', timezone: 'Asia/Manila' },
  });
  const goal = await f.goals.createGoal(
    a,
    {
      title: 'Cycling expedition',
      description: '**Daily practice** and a comfortable pace.',
      targetDate: '2027-02-01',
    },
    randomUUID(),
  );
  await f.goals.createProject(
    a,
    {
      title: 'Cycling preparation',
      description: 'Prepare the bicycle and plan a short route.',
      goalId: goal.id,
      status: 'PAUSED',
    },
    randomUUID(),
  );
  await f.goals.createGoal(
    a,
    {
      title: 'Cycling cycling cycling previous expedition',
      status: 'COMPLETED',
    },
    randomUUID(),
  );
  await f.memory(a, 'I enjoy cycling at a comfortable pace.');
  await f.drain(a.userId);
  const message = await f.message(a, 'cycling'),
    generation = f.app.get(GenerationService);
  const admission = await generation.admit(
    a,
    message.conversationId,
    message.id,
    randomUUID(),
  );
  await generation.run(
    a,
    admission,
    randomUUID(),
    new AbortController().signal,
    async () => {},
  );
  await f.goals.patchGoal(a, goal.id, { targetDate: '2027-03-01' }, '1');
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
  await f.app.listen(3011, 'localhost');
  console.log(
    'Set20 synthetic API ready at localhost:3011; all providers are fake, embeddings disabled.',
  );
  const timer = setInterval(() => {
    void access(stopFile).then(
      async () => {
        clearInterval(timer);
        await f.close();
        await unlink(authFile);
        await unlink(stopFile);
        console.log(
          'Set20 synthetic data and authentication removed; API stopped.',
        );
      },
      () => {},
    );
  }, 1000);
}
void main().catch(() => {
  console.error(
    'Set20 fixture failed. Check the isolated test database and local ports.',
  );
  process.exitCode = 1;
});
