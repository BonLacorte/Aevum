// Test-only HTTPS edge + fake-provider application. Never part of production.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'node:https';
import { request as upstream } from 'node:http';
import { randomUUID } from 'node:crypto';
import { searchFixture } from '../search-fixture';
import { token, hash } from '../../src/http/crypto';
import { JournalService } from '../../src/journal/service';

async function main() {
  assert.equal(process.env.NODE_ENV, 'test');
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  const f = await searchFixture(
    { unavailable: 'EMBEDDINGS_DISABLED' },
    undefined,
    undefined,
    {
      webOrigin: 'https://localhost:3443',
      webOrigins: ['https://localhost:3443'],
      publicApiUrl: 'https://localhost:3443',
      nodeEnv: 'production',
    },
  );
  const auth = await f.owner();
  const raw = token();
  await f.db.session.update({
    where: { id: auth.sessionId },
    data: { tokenHash: hash(raw) },
  });
  auth.tokenHash = hash(raw);
  await f.db.user.update({
    where: { id: auth.userId },
    data: {
      email: 'release-browser@example.test',
      displayName: 'Release validation',
      timezone: 'Asia/Manila',
    },
  });
  await f.memory(auth, 'Synthetic lavender preference');
  await f.message(
    auth,
    'Synthetic safe **Markdown** <script>window.injected=true</script>',
  );
  await f.app.get(JournalService).create(
    auth,
    {
      title: 'Synthetic journal',
      body: 'A synthetic lavender day.',
      tags: ['Example'],
      entryDate: '2026-10-10',
    },
    randomUUID(),
  );
  const goal = await f.goals.createGoal(
    auth,
    { title: 'Synthetic garden' },
    randomUUID(),
  );
  await f.goals.createProject(
    auth,
    { title: 'Synthetic planting', goalId: goal.id },
    randomUUID(),
  );
  await f.drain(auth.userId);
  await f.app.listen(3011, 'localhost');
  const output = resolve('../../output/playwright/set24');
  await mkdir(output, { recursive: true });
  const edge = createServer(
    {
      key: await readFile(resolve(output, 'test-key.pem')),
      cert: await readFile(resolve(output, 'test-cert.pem')),
    },
    (req, res) => {
      const target = upstream(
        {
          hostname: 'localhost',
          port: req.url?.startsWith('/api/v1/') ? 3011 : 3010,
          method: req.method,
          path: req.url,
          headers: req.headers,
        },
        (incoming) => {
          res.writeHead(incoming.statusCode ?? 502, {
            ...incoming.headers,
            'strict-transport-security': 'max-age=31536000',
          });
          incoming.pipe(res);
        },
      );
      target.on('error', () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.pipe(target);
      res.on('close', () => {
        if (!res.writableFinished) target.destroy();
      });
    },
  );
  await new Promise<void>((resolve) => edge.listen(3443, 'localhost', resolve));
  await writeFile(
    resolve(output, 'browser-session.json'),
    JSON.stringify({
      name: '__Host-aevum_session',
      value: raw,
      url: 'https://localhost:3443',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    }),
  );
  console.log('Provider-free HTTPS fixture ready on localhost:3443.');
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    edge.closeAllConnections();
    edge.close();
    void f.close().finally(() => process.exit());
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
void main().catch(() => {
  console.error('Browser fixture failed (diagnostics redacted).');
  process.exitCode = 1;
});
