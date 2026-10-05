// Isolated provider-free browser fixture. Never uses the development account.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, writeFile, unlink, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Request, Response } from 'express';
import { searchFixture } from '../search-fixture';
import { SessionService } from '../../src/auth/session.service';
import { eraseWorkspace } from '../../src/privacy/inventory';
import { JournalService } from '../../src/journal/service';
import { hash, csrfFor } from '../../src/http/crypto';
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
  const dir = resolve('../../output/playwright');
  await mkdir(dir, { recursive: true });
  const authFile = resolve(dir, 'set23-browser-auth.json'),
    stop = resolve(dir, 'set23-browser-stop'),
    loginFile = resolve(dir, 'set23-browser-login');
  const exists = (p: string) =>
    access(p).then(
      () => true,
      () => false,
    );
  assert.ok(
    !(await exists(authFile)),
    'Clean previous fixture before running.',
  );
  const sub = randomUUID(),
    ids = new Set<string>();
  async function login() {
    const cookies: string[] = [];
    await f.app.get(SessionService).login(
      {
        sub,
        email: 'privacy-browser@example.test',
        name: 'Privacy validation',
        timezone: 'Asia/Manila',
      },
      { headers: {} } as Request,
      {
        append: (_: string, c: string) => cookies.push(c),
      } as unknown as Response,
    );
    const raw = cookies
      .find((c) => c.startsWith('aevum_session='))!
      .split(';')[0]!
      .split('=')[1]!;
    const s = await f.db.session.findUniqueOrThrow({
      where: { tokenHash: hash(raw) },
    });
    ids.add(s.userId);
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
    return {
      userId: s.userId,
      sessionId: s.id,
      tokenHash: hash(raw),
      csrfToken: csrfFor(raw),
      cookies,
    };
  }
  const a = await login();
  await f.memory(a, 'Synthetic lavender preference');
  await f.message(a, 'Synthetic **private** message 😀');
  await f.app.get(JournalService).create(
    a,
    {
      body: 'Synthetic exact Journal',
      entryDate: '2026-10-05',
      tags: ['Example'],
    },
    randomUUID(),
  );
  await f.goals.createGoal(a, { title: 'Synthetic garden' }, randomUUID());
  await f.app.listen(3011, 'localhost');
  // Separate loopback-only test helper; never registered in the application.
  const helper = createServer((req, res) => {
    if (req.url === '/' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'Cache-Control': 'no-store',
      });
      res.end(
        '<h1>Disposable Set 23 test account</h1><p>Synthetic data only. Local fake verified identity; no Google calls.</p><form method="post" action="/login"><button>Sign in to synthetic account</button></form>',
      );
    } else if (
      req.url === '/login' &&
      req.method === 'POST' &&
      req.headers.origin === 'http://localhost:3012'
    ) {
      req.resume();
      void login()
        .then((a) => {
          res.writeHead(302, {
            'Set-Cookie': a.cookies,
            Location: 'http://localhost:3010/account',
            'Cache-Control': 'no-store',
          });
          res.end();
        })
        .catch(() => {
          res.writeHead(500);
          res.end();
        });
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) =>
    helper.listen(3012, 'localhost', resolve),
  );
  console.log(
    'Set23 fake API ready on localhost:3011; synthetic email privacy-browser@example.test.',
  );
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void (async () => {
      if (await exists(stop)) {
        clearInterval(timer);
        await new Promise<void>((resolve, reject) =>
          helper.close((e) => (e ? reject(e) : resolve())),
        );
        for (const userId of ids)
          await f.db.$transaction(async (tx) => {
            await eraseWorkspace(tx, userId);
            await tx.authIdentity.deleteMany({ where: { userId } });
            await tx.user.deleteMany({ where: { id: userId } });
          });
        await f.app.close();
        await unlink(authFile);
        await unlink(stop);
        console.log('Set23 synthetic fixture cleaned.');
      } else if (await exists(loginFile)) {
        await login();
        await unlink(loginFile);
        console.log('Fresh synthetic sign-in ready.');
      }
    })()
      .catch(() => console.error('Synthetic privacy fixture operation failed.'))
      .finally(() => {
        busy = false;
      });
  }, 500);
}
void main().catch(() => {
  console.error('Privacy browser fixture failed.');
  process.exitCode = 1;
});
