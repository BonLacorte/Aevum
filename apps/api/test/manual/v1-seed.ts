import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { searchFixture } from '../search-fixture';
import { JournalService } from '../../src/journal/service';
import { GenerationService } from '../../src/generation/generation.service';

async function main() {
  assert.match(
    new URL(process.env.DATABASE_URL!).pathname,
    /^\/aevum_set24_[a-z]+_\d+_test$/,
  );
  assert.equal(process.env.NODE_ENV, 'test');
  const f = await searchFixture();
  try {
    const a = await f.owner();
    await f.db.authIdentity.create({
      data: {
        userId: a.userId,
        providerAccountId: randomUUID(),
        email: 'synthetic@example.test',
      },
    });
    const memory = await f.memory(a, 'Synthetic lavender preference');
    const goal = await f.goals.createGoal(
      a,
      { title: 'Synthetic lavender garden' },
      randomUUID(),
    );
    const project = await f.goals.createProject(
      a,
      { title: 'Synthetic lavender plants', goalId: goal.id },
      randomUUID(),
    );
    await f.db.memoryGoalRelation.create({
      data: { userId: a.userId, memoryId: memory.id, goalId: goal.id },
    });
    await f.db.memoryProjectRelation.create({
      data: { userId: a.userId, memoryId: memory.id, projectId: project.id },
    });
    await f.app.get(JournalService).create(
      a,
      {
        title: 'Synthetic lavender afternoon',
        body: 'Synthetic **lavender** journal 😀',
        entryDate: '2026-10-10',
        tags: ['Synthetic'],
      },
      randomUUID(),
    );
    await f.drain(a.userId);
    const message = await f.message(a, 'lavender');
    const gen = f.app.get(GenerationService);
    const admission = await gen.admit(
      a,
      message.conversationId,
      message.id,
      randomUUID(),
    );
    await gen.run(
      a,
      admission,
      randomUUID(),
      new AbortController().signal,
      async () => {},
    );
    assert.ok(
      await f.db.generationEvidence.count({ where: { userId: a.userId } }),
    );
    const [vectors] = await f.db.$queryRaw<
      { n: number }[]
    >`SELECT count(*)::int n FROM search_documents WHERE user_id=${a.userId}::uuid AND embedding IS NOT NULL`;
    assert.ok(vectors!.n > 0);
    console.log(
      'Synthetic canonical/derived fixture seeded with deterministic providers.',
    );
  } finally {
    await f.app.close();
  } // Retain synthetic rows for backup/restore validation.
}
void main().catch(() => {
  console.error('Synthetic fixture failed (details redacted).');
  process.exitCode = 1;
});
