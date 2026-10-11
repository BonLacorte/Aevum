// Copy the reviewable Set 24 patch only. Never copy local credentials/runtime state.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
const root = realpathSync(process.cwd());
const target = realpathSync(process.argv[2]);
assert.notEqual(root, target);
const git = (args, cwd = root) =>
  execFileSync('git', ['-c', 'core.safecrlf=false', ...args], {
    cwd,
    encoding: 'utf8',
  }).trim();
assert.equal(
  git(['rev-parse', 'HEAD'], target),
  '65c867d5f8d1bef03466f6bed5f6c60cbbc2786f',
);
for (const file of ['package.json', 'pnpm-lock.yaml']) {
  const committed = execFileSync('git', ['show', `HEAD:${file}`], {
    cwd: target,
  });
  assert.equal(
    readFileSync(resolve(target, file), 'utf8').replaceAll('\r\n', '\n'),
    committed.toString().replaceAll('\r\n', '\n'),
  );
}
// Windows core.autocrlf may expand committed LF text on checkout. Normalize
// only that reversible encoding in the isolated checkout, never the source.
for (const file of git(['ls-files'], target).split('\n')) {
  const path = resolve(target, file);
  if (!existsSync(path)) continue;
  const bytes = readFileSync(path);
  if (!bytes.includes(0) && bytes.includes(Buffer.from('\r\n')))
    writeFileSync(path, bytes.toString('utf8').replaceAll('\r\n', '\n'));
}
const protectedFiles = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'apps/web/next-env.d.ts',
]);
const files = new Set([
  ...git(['diff', '--name-only']).split('\n'),
  ...git(['ls-files', '--others', '--exclude-standard']).split('\n'),
]);
let count = 0;
for (const file of files) {
  if (!file || protectedFiles.has(file)) continue;
  assert.ok(
    file.endsWith('/.env.example') ||
      !/(^|\/)(\.env[^/]*|node_modules|\.next|output|generated|\.git)(\/|$)/.test(
        file,
      ),
  );
  const destination = resolve(target, file);
  assert.ok(!relative(target, destination).startsWith('..' + sep));
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(resolve(root, file), destination);
  count++;
}
console.log(
  `Copied ${count} approved candidate files; protected/runtime files excluded.`,
);
