import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readEnvironment } from '../../src/config/environment';
import { PrismaService } from '../../src/database/prisma.service';

test('Prisma connects to PostgreSQL and the migrated vector extension is usable', async () => {
  const prisma = new PrismaService(readEnvironment(process.env));
  try {
    const rows = await prisma.$queryRaw<
      Array<{ result: number }>
    >`SELECT 1::integer AS result`;
    assert.equal(rows[0]?.result, 1);
    const extensions = await prisma.$queryRaw<
      Array<{ extversion: string }>
    >`SELECT extversion FROM pg_extension WHERE extname = 'vector'`;
    assert.ok(
      extensions[0]?.extversion,
      'The vector extension migration must be applied.',
    );
    const distances = await prisma.$queryRaw<
      Array<{ distance: number }>
    >`SELECT '[1,2,3]'::vector <-> '[1,2,3]'::vector AS distance`;
    assert.equal(distances[0]?.distance, 0);
  } finally {
    await prisma.onApplicationShutdown();
  }
});
