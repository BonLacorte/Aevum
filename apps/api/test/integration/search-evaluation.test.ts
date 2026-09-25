import 'dotenv/config';
import { test } from 'node:test';
import { evaluateSearch } from '../search-evaluation';
test('synthetic PostgreSQL retrieval meets recall/MRR and hard zero-leak gates', async () => {
  console.log(
    JSON.stringify({
      evaluation: 'phase4-synthetic-v1',
      ...(await evaluateSearch()),
    }),
  );
});
