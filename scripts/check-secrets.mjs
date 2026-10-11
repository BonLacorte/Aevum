import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve, relative } from 'node:path';

const root = process.cwd();
const tracked = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean);
const findings = [];
const patterns = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['provider-token', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}/],
  ['github-token', /\b(?:ghp_|github_pat_)[A-Za-z0-9_]{30,}/],
  ['aws-access-id', /\bAKIA[A-Z0-9]{16}\b/],
];
const known = Object.entries(process.env)
  .filter(
    ([name, value]) =>
      /^(OPENAI_API_KEY|GOOGLE_CLIENT_SECRET|AUTH_SECRET)$/.test(name) &&
      value &&
      value.length >= 20,
  )
  .map(([, value]) => value);
function scan(file, built = false) {
  if (
    !/\.(?:[cm]?[jt]sx?|json|md|ya?ml|env|map|html|css|txt|toml|sql)$/.test(
      file,
    ) &&
    !file.includes('.env')
  )
    return;
  const absolute = resolve(root, file);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) return;
  const text = readFileSync(absolute, 'utf8');
  text.split('\n').forEach((line, index) => {
    for (const [category, pattern] of patterns) {
      if (pattern.test(line))
        findings.push({ file, line: index + 1, category });
    }
    if (built && known.some((secret) => line.includes(secret)))
      findings.push({
        file,
        line: index + 1,
        category: 'configured-secret-in-build',
      });
  });
}
for (const file of tracked) {
  if (/(^|\/)\.env(?:\.|$)/.test(file) && !file.endsWith('.env.example'))
    findings.push({ file, category: 'tracked-environment-file' });
  scan(file);
}
let builtFiles = 0;
function walk(directory) {
  if (!existsSync(directory)) return;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.isFile()) {
      scan(relative(root, path), true);
      builtFiles++;
    }
  }
}
for (const directory of [
  'apps/web/.next/static',
  'apps/web/.next/server',
  'apps/api/dist',
  'packages/shared/dist',
])
  walk(resolve(root, directory));
console.log(
  JSON.stringify(
    { trackedFiles: tracked.length, builtFiles, findings },
    null,
    2,
  ),
);
if (!builtFiles || findings.length) process.exitCode = 1;
