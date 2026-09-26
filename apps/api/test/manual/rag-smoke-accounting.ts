import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { open, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import tls from 'node:tls';

const originalHash =
  'f185b7e3d19527759db58f605f2932eb2f79a4210866ab0901e2ec6d61089f14';
export const lifetimeCaps = {
  chat: 5,
  embedding: 8,
  combined: 13,
  embeddingInputBound: 1536,
};
const authorization = {
  id: 'phase5-supplement-20260926',
  originalLedgerSha256: originalHash,
  originalConsumption: {
    chat: 1,
    embedding: 3,
    combined: 4,
    embeddingInputBound: 36,
  },
  supplemental: { chat: 1, embedding: 3, combined: 4 },
  lifetimeCaps,
};
export function assertDispatchBudget(
  totals: { chat: number; embedding: number; embeddingInputBound: number },
  type: 'chat' | 'embedding',
  tokens: number,
) {
  assert.ok(
    totals.chat + totals.embedding < lifetimeCaps.combined,
    'SMOKE_COMBINED_CAP',
  );
  assert.ok(totals[type] < lifetimeCaps[type], 'SMOKE_TYPE_CAP');
  assert.ok(
    Number.isSafeInteger(tokens) &&
      tokens >= 0 &&
      totals.embeddingInputBound + tokens <= lifetimeCaps.embeddingInputBound,
    'SMOKE_TOKEN_CAP',
  );
}
export function safeTransportError(error: unknown) {
  const e = error as {
    name?: string;
    code?: string;
    syscall?: string;
    hostname?: string;
    cause?: { code?: string; syscall?: string; hostname?: string };
  };
  const safe = (value: unknown) =>
    typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,253}$/.test(value)
      ? value
      : null;
  const code = safe(e?.cause?.code ?? e?.code);
  return {
    errorClass: safe(e?.name),
    code,
    syscall: safe(e?.cause?.syscall ?? e?.syscall),
    hostname: safe(e?.cause?.hostname ?? e?.hostname),
    networkPhase:
      code === 'ENOTFOUND' || code === 'EAI_AGAIN'
        ? 'dns'
        : code && /TLS|SSL|CERT/.test(code)
          ? 'tls'
          : 'connect-or-stream',
  };
}
export async function preflight() {
  const hostname = 'api.openai.com';
  const proxyNames = [
    ...new Set([
      'HTTP_PROXY',
      'HTTPS_PROXY',
      'ALL_PROXY',
      'NO_PROXY',
      'http_proxy',
      'https_proxy',
      'all_proxy',
      'no_proxy',
      ...Object.keys(process.env).filter((k) => /proxy/i.test(k)),
    ]),
  ].sort();
  console.log(
    JSON.stringify({
      preflight: 'environment',
      runtime: process.execPath,
      version: process.version,
      hostname,
      baseUrlOverrideActive: Boolean(process.env.OPENAI_BASE_URL),
      proxyPresence: Object.fromEntries(
        proxyNames.map((k) => [k, Object.hasOwn(process.env, k)]),
      ),
    }),
  );
  assert.ok(!process.env.OPENAI_BASE_URL, 'SMOKE_BASE_URL_OVERRIDE');
  const address = await lookup(hostname);
  console.log(
    JSON.stringify({
      preflight: 'dns',
      hostname,
      success: true,
      family: address.family,
    }),
  );
  await new Promise<void>((resolveDone, reject) => {
    const socket = tls.connect(
      {
        host: hostname,
        port: 443,
        servername: hostname,
        rejectUnauthorized: true,
      },
      () => {
        const authorized = socket.authorized;
        socket.destroy();
        if (authorized) resolveDone();
        else reject(new Error('SMOKE_TLS_UNVERIFIED'));
      },
    );
    socket.setTimeout(7000, () => {
      socket.destroy();
      reject(new Error('SMOKE_TLS_TIMEOUT'));
    });
    socket.once('error', reject);
  });
  console.log(
    JSON.stringify({
      preflight: 'tls',
      hostname,
      success: true,
      certificateVerified: true,
    }),
  );
}
export async function supplementalAccounting(directory: string) {
  const originalPath = resolve(directory, 'phase5-smoke-budget.json');
  const authorizationPath = resolve(
    directory,
    'phase5-smoke-supplement-authorization.json',
  );
  const eventsPath = resolve(directory, 'phase5-smoke-supplement-events.jsonl');
  const expectedAuthorization = JSON.stringify(authorization, null, 2) + '\n';
  const verifyOriginal = async () =>
    assert.equal(
      createHash('sha256')
        .update(await readFile(originalPath))
        .digest('hex'),
      originalHash,
      'SMOKE_ORIGINAL_LEDGER_CHANGED',
    );
  await verifyOriginal();
  try {
    const file = await open(authorizationPath, 'wx', 0o600);
    try {
      await file.writeFile(expectedAuthorization);
      await file.sync();
    } finally {
      await file.close();
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
  const verifyAuthorization = async () =>
    assert.equal(
      await readFile(authorizationPath, 'utf8'),
      expectedAuthorization,
      'SMOKE_AUTHORIZATION_CHANGED',
    );
  await verifyAuthorization();
  const totals = { chat: 1, embedding: 3, embeddingInputBound: 36 };
  let prior = '';
  try {
    prior = await readFile(eventsPath, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  for (const line of prior.split('\n').filter(Boolean)) {
    const event = JSON.parse(line);
    if (event.event !== 'reserved') continue;
    assert.ok(event.type === 'chat' || event.type === 'embedding');
    assertDispatchBudget(totals, event.type, event.embeddingInputBound);
    totals[event.type as 'chat' | 'embedding']++;
    totals.embeddingInputBound += event.embeddingInputBound;
    assert.equal(
      event.ordinal,
      totals.chat + totals.embedding,
      'SMOKE_LEDGER_SEQUENCE',
    );
  }
  const record = async (event: Record<string, unknown>) => {
    await verifyOriginal();
    await verifyAuthorization();
    const file = await open(eventsPath, 'a', 0o600);
    try {
      await file.writeFile(
        JSON.stringify({
          authorization: authorization.id,
          at: new Date().toISOString(),
          ...event,
        }) + '\n',
      );
      await file.sync();
    } finally {
      await file.close();
    }
  };
  return {
    totals,
    record,
    verifyOriginal,
    reserve: async (type: 'chat' | 'embedding', tokens: number) => {
      assertDispatchBudget(totals, type, tokens);
      const ordinal = totals.chat + totals.embedding + 1;
      await record({
        event: 'reserved',
        ordinal,
        type,
        embeddingInputBound: tokens,
      });
      totals[type]++;
      totals.embeddingInputBound += tokens;
      return ordinal;
    },
  };
}
