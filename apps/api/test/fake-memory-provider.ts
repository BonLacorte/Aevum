import type {
  MemoryExtractionProvider,
  MemoryReconciliationProvider,
  MemoryProviderRequest,
} from '../src/memory/provider';
import type { Candidate, Decision } from '../src/memory/domain';
export function candidate(content: string, sourceExcerpt = content): Candidate {
  return {
    type: 'PREFERENCE',
    content,
    confidence: 0.9,
    aiImportance: 3,
    validFrom: null,
    validUntil: null,
    sourceExcerpt,
    sourceStart: null,
    sourceEnd: null,
    originalTemporalExpression: null,
    resolvedTemporalValue: null,
  };
}
export function decision(
  candidateIndex = 0,
  outcome: Decision['outcome'] = 'NEW',
  targetMemoryId: string | null = null,
  supersedesMemoryId: string | null = null,
): Decision {
  return {
    candidateIndex,
    outcome,
    targetMemoryId,
    supersedesMemoryId,
    targetCandidateIndex: null,
  };
}
export class FakeMemoryProvider
  implements MemoryExtractionProvider, MemoryReconciliationProvider
{
  calls: { kind: string; request: MemoryProviderRequest }[] = [];
  extraction: (r: MemoryProviderRequest, s: AbortSignal) => Promise<unknown> =
    async () => ({ candidates: [] });
  reconciliation: (
    r: MemoryProviderRequest,
    s: AbortSignal,
  ) => Promise<unknown> = async (r) => ({
    decisions: (r.input as { candidates: Candidate[] }).candidates.map((_, i) =>
      decision(i),
    ),
  });
  extract(r: MemoryProviderRequest, s: AbortSignal) {
    this.calls.push({ kind: 'extract', request: r });
    return this.extraction(r, s);
  }
  reconcile(r: MemoryProviderRequest, s: AbortSignal) {
    this.calls.push({ kind: 'reconcile', request: r });
    return this.reconciliation(r, s);
  }
}
