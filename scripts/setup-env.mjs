import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomBytes } from 'node:crypto';

for (const path of ['.env', 'apps/api/.env', 'apps/web/.env.local']) {
  const example =
    path === 'apps/web/.env.local'
      ? 'apps/web/.env.example'
      : `${path}.example`;
  try {
    await copyFile(example, path, constants.COPYFILE_EXCL);
    console.log(`Created ${path} with local-only example values.`);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log(`Preserved existing ${path}.`);
  }
}

// Preserve provider credentials and customized addresses. Migrate only the
// exact Phase 0 loopback defaults, and create a local secret without printing it.
const apiPath = 'apps/api/.env';
let api = await readFile(apiPath, 'utf8');
api = api.replace(/^API_HOST=127\.0\.0\.1\r?$/m, 'API_HOST=localhost');
if (!/^PUBLIC_API_URL=/m.test(api))
  api += '\nPUBLIC_API_URL=http://localhost:3001\n';
if (!/^AUTH_SECRET=.+/m.test(api)) {
  const entry = `AUTH_SECRET=${randomBytes(32).toString('hex')}`;
  api = /^AUTH_SECRET=\s*$/m.test(api)
    ? api.replace(/^AUTH_SECRET=\s*$/m, entry)
    : `${api}\n${entry}\n`;
}
await writeFile(apiPath, api);
const webPath = 'apps/web/.env.local';
const web = await readFile(webPath, 'utf8');
await writeFile(
  webPath,
  web.replace(
    'NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:3001/api/v1',
    'NEXT_PUBLIC_API_BASE_URL=http://localhost:3001/api/v1',
  ),
);
console.log(
  'Local auth secret configured; Phase 0 browser defaults updated to localhost.',
);
