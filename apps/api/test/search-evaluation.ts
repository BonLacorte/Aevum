import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { JournalService } from '../src/journal/service';
import { searchFixture } from './search-fixture';
import { fakeVector, semanticGroups } from './fake-embedding-provider';

export async function evaluateSearch() {
  const f = await searchFixture();
  try {
    const a = await f.owner(),
      b = await f.owner();
    const questions: { query: string; relevant: string[] }[] = [];
    const forbidden = new Set<string>();
    for (const words of semanticGroups) {
      const canonical = await f.memory(
        a,
        `I enjoy ${words[0]} during my free time.`,
      );
      const other = await f.memory(
        b,
        `I enjoy ${words[0]} during my free time.`,
      );
      forbidden.add(other.id);
      const goal = await f.goals.createGoal(
        a,
        { title: `${words[0]} practice` },
        randomUUID(),
      );
      const project = await f.goals.createProject(
        a,
        { title: `${words[0]} preparation`, goalId: goal.id, status: 'PAUSED' },
        randomUUID(),
      );
      const historical = await f.goals.createGoal(
        a,
        {
          title: `${words[0]} ${words[0]} ${words[0]} previous plan`,
          status: 'COMPLETED',
        },
        randomUUID(),
      );
      const archivedProject = await f.goals.createProject(
        a,
        {
          title: `${words[0]} ${words[0]} ${words[0]} previous project`,
          goalId: goal.id,
          status: 'ARCHIVED',
        },
        randomUUID(),
      );
      const foreignGoal = await f.goals.createGoal(
        b,
        { title: `${words[0]} private plan` },
        randomUUID(),
      );
      forbidden.add(foreignGoal.id);
      const archived = await f.memory(a, `I previously enjoyed ${words[0]}.`);
      forbidden.add(archived.id);
      await f.db.memory.update({
        where: { id: archived.id },
        data: { status: 'ARCHIVED' },
      });
      const superseded = await f.memory(
        a,
        `My old preference was ${words[0]}.`,
      );
      forbidden.add(superseded.id);
      await f.db.memory.update({
        where: { id: superseded.id },
        data: { status: 'SUPERSEDED' },
      });
      const assistant = await f.message(
        a,
        `${words[0]} might suit you.`,
        'ASSISTANT',
      );
      forbidden.add(assistant.id);
      await f.message(
        a,
        `Unrelated synthetic note number ${questions.length}.`,
      );
      questions.push(
        {
          query: words[0]!,
          relevant: [
            canonical.id,
            goal.id,
            project.id,
            historical.id,
            archivedProject.id,
          ],
        },
        {
          query: words[1]!,
          relevant: [
            canonical.id,
            goal.id,
            project.id,
            historical.id,
            archivedProject.id,
          ],
        },
      );
    }
    await f.drain(a.userId);
    await f.drain(b.userId);
    const stale = await f.memory(a, 'Tea is an old preference');
    await f.drain(a.userId);
    await f.mem.correct(
      a,
      stale.id,
      { content: 'Cycling is the updated preference', type: 'PREFERENCE' },
      randomUUID(),
      String(stale.version),
    );
    forbidden.add(stale.id);
    let recall = 0,
      mrr = 0,
      leaks = 0,
      agreement = 0;
    for (const q of questions) {
      const request = { query: q.query, purpose: 'PERSONAL_CONTEXT' as const };
      const result = await f.retrieval.retrieve(a, request);
      assert.equal(result.mode, 'HYBRID');
      const ids = result.hits.map((h) => h.sourceId);
      leaks += ids.filter((id) => forbidden.has(id)).length;
      recall +=
        q.relevant.filter((id) => ids.slice(0, 5).includes(id)).length /
        q.relevant.length;
      const rank = ids.slice(0, 10).findIndex((id) => q.relevant.includes(id));
      mrr += rank < 0 ? 0 : 1 / (rank + 1);
      const approx = await f.retrieval.evaluateCandidates(
        a,
        request,
        fakeVector(q.query),
        false,
      );
      const exact = await f.retrieval.evaluateCandidates(
        a,
        request,
        fakeVector(q.query),
        true,
      );
      agreement += exact.length
        ? approx.filter((hit) => exact.some((e) => e.sourceId === hit.sourceId))
            .length / exact.length
        : 1;
    }
    for (const query of [
      'quantum zeppelins',
      'submarine origami',
      'volcanic chess',
    ])
      assert.equal(
        (await f.retrieval.retrieve(a, { query, purpose: 'PERSONAL_CONTEXT' }))
          .hits.length,
        0,
      );
    f.env.unavailable = 'EMBEDDINGS_DISABLED';
    let lexicalRecall = 0;
    for (const q of questions.filter((_, i) => i % 2 === 0)) {
      const result = await f.retrieval.retrieve(a, {
        query: q.query,
        purpose: 'PERSONAL_CONTEXT',
      });
      assert.equal(result.mode, 'LEXICAL_ONLY');
      lexicalRecall +=
        q.relevant.filter((id) =>
          result.hits.slice(0, 5).some((h) => h.sourceId === id),
        ).length / q.relevant.length;
      assert.ok(result.hits.every((h) => !forbidden.has(h.sourceId)));
    }
    const metrics = {
      positiveQueries: questions.length,
      negativeQueries: 3,
      recallAt5: recall / questions.length,
      mrrAt10: mrr / questions.length,
      lexicalRecallAt5: lexicalRecall / (questions.length / 2),
      approximateExactRecall: agreement / questions.length,
      leaks,
    };
    assert.ok(metrics.recallAt5 >= 0.9);
    assert.ok(metrics.mrrAt10 >= 0.85);
    assert.equal(leaks, 0);
    assert.equal(metrics.approximateExactRecall, 1);
    assert.equal(metrics.lexicalRecallAt5, 1);
    // Independent Journal dataset keeps the original five-relevant-item recall@5 gate intact.
    const journalOwner = await f.owner(),
      foreignOwner = await f.owner(),
      journal = f.app.get(JournalService);
    const journalQuestions: { query: string; relevant: string }[] = [],
      journalForbidden = new Set<string>();
    f.env.unavailable = undefined;
    for (const words of semanticGroups) {
      const e = await journal.create(
        journalOwner,
        {
          title: words[0] + ' reflection',
          body: 'I wrote about ' + words[0] + ' today.',
          entryDate: '2020-01-01',
        },
        randomUUID(),
      );
      const foreign = await journal.create(
        foreignOwner,
        { body: words[0] + ' private' },
        randomUUID(),
      );
      journalForbidden.add(foreign.id);
      journalQuestions.push(
        { query: words[0]!, relevant: e.id },
        { query: words[1]!, relevant: e.id },
      );
    }
    await f.drain(journalOwner.userId);
    await f.drain(foreignOwner.userId);
    const staleJournal = await journal.create(
      journalOwner,
      { body: 'cycling stale historical' },
      randomUUID(),
    );
    await f.drain(journalOwner.userId);
    await journal.patch(
      journalOwner,
      staleJournal.id,
      { body: 'unrelated replacement' },
      '1',
    );
    journalForbidden.add(staleJournal.id);
    let jr = 0,
      jm = 0,
      jl = 0,
      ja = 0;
    for (const q of journalQuestions) {
      const req = {
        query: q.query,
        purpose: 'PERSONAL_CONTEXT' as const,
        sourceTypes: ['JOURNAL' as const],
      };
      const result = await f.retrieval.retrieve(journalOwner, req),
        ids = result.hits.map((h) => h.sourceId);
      assert.ok(ids.every((id) => !journalForbidden.has(id)));
      jr += Number(ids.slice(0, 5).includes(q.relevant));
      const rank = ids.slice(0, 10).indexOf(q.relevant);
      jm += rank < 0 ? 0 : 1 / (rank + 1);
      const approx = await f.retrieval.evaluateCandidates(
          journalOwner,
          req,
          fakeVector(q.query),
          false,
        ),
        exact = await f.retrieval.evaluateCandidates(
          journalOwner,
          req,
          fakeVector(q.query),
          true,
        );
      ja += exact.length
        ? approx.filter((h) => exact.some((e) => e.sourceId === h.sourceId))
            .length / exact.length
        : 1;
    }
    f.env.unavailable = 'EMBEDDINGS_DISABLED';
    for (const q of journalQuestions.filter((_, i) => i % 2 === 0)) {
      const r = await f.retrieval.retrieve(journalOwner, {
        query: q.query,
        purpose: 'USER_SEARCH',
        sourceTypes: ['JOURNAL'],
      });
      jl += Number(r.hits.slice(0, 5).some((h) => h.sourceId === q.relevant));
    }
    for (const query of [
      'quantum zeppelins',
      'submarine origami',
      'volcanic chess',
    ])
      assert.equal(
        (
          await f.retrieval.retrieve(journalOwner, {
            query,
            purpose: 'PERSONAL_CONTEXT',
          })
        ).hits.length,
        0,
      );
    const journalMetrics = {
      positiveQueries: journalQuestions.length,
      negativeQueries: 3,
      recallAt5: jr / journalQuestions.length,
      mrrAt10: jm / journalQuestions.length,
      lexicalRecallAt5: jl / (journalQuestions.length / 2),
      approximateExactRecall: ja / journalQuestions.length,
      leaks: 0,
    };
    assert.ok(journalMetrics.recallAt5 >= 0.9);
    assert.ok(journalMetrics.mrrAt10 >= 0.85);
    assert.equal(journalMetrics.lexicalRecallAt5, 1);
    assert.equal(journalMetrics.approximateExactRecall, 1);
    return { ...metrics, journal: journalMetrics };
  } finally {
    await f.close();
  }
}
