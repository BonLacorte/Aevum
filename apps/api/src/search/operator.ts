import 'reflect-metadata';
import { config } from 'dotenv';
import { readEnvironment } from '../config/environment';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import { readSearchEnvironment } from './config';
import { OpenAIEmbeddingProvider } from './provider';
import { SearchIndexer } from './indexer';
import { SearchMaintenance } from './maintenance';
import { parseArgs } from 'node:util';

async function main() {
  config({ quiet: true });
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      user: { type: 'string' },
      'all-users': { type: 'boolean' },
      source: { type: 'string', default: 'all' },
      'batch-size': { type: 'string', default: '100' },
      cursor: { type: 'string' },
      apply: { type: 'boolean' },
      'retry-failed': { type: 'boolean' },
      'regenerate-embeddings': { type: 'boolean' },
    },
  });
  const mode = positionals[0],
    source = values.source;
  if (
    !['backfill', 'rebuild'].includes(mode ?? '') ||
    !['all', 'memory', 'message', 'goal', 'project', 'journal'].includes(
      source!,
    )
  )
    throw new Error(
      'Use backfill|rebuild with explicit --user UUID or --all-users.',
    );
  const db = new PrismaService(readEnvironment(process.env));
  try {
    const env = readSearchEnvironment(process.env),
      uow = new UnitOfWork(db);
    // No Nest bootstrap and no running workers. Provider requests occur only in durable workers.
    const maintenance = new SearchMaintenance(
      db,
      uow,
      new SearchIndexer(uow, env, new OpenAIEmbeddingProvider(env)),
      env,
    );
    const result = await maintenance.run(
      {
        mode: mode as 'backfill' | 'rebuild',
        source: source as
          'all' | 'memory' | 'message' | 'goal' | 'project' | 'journal',
        userId: values.user,
        allUsers: values['all-users'],
        batchSize: Number(values['batch-size']),
        cursor: values.cursor,
        apply: !!values.apply,
        retryFailed: !!values['retry-failed'],
        regenerateEmbeddings: !!values['regenerate-embeddings'],
      },
      (counts) => console.log(JSON.stringify(counts)),
    );
    console.log(JSON.stringify(result));
  } finally {
    await db.$disconnect();
  }
}
void main().catch(() => {
  console.error(
    'Search maintenance failed. Check command options and database configuration.',
  );
  process.exitCode = 1;
});
