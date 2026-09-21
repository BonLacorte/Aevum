import { copyFile } from 'node:fs/promises';
import { constants } from 'node:fs';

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
