import { createHash } from 'node:crypto';
import type {
  EmbeddingProvider,
  EmbeddingRequest,
  EmbeddingResult,
} from '../src/search/provider';
export const semanticGroups = [
  ['tea', 'chai'],
  ['cycling', 'bicycle'],
  ['gardening', 'horticulture'],
  ['piano', 'keyboard'],
  ['french', 'francais'],
  ['vegetarian', 'meatless'],
  ['ocean', 'seaside'],
  ['painting', 'watercolor'],
  ['astronomy', 'stargazing'],
  ['running', 'jogging'],
];
export function fakeVector(input: string): number[] {
  const vector = Array<number>(1536).fill(0);
  const terms: string[] = input.toLowerCase().match(/[a-z]+/g) ?? [];
  const group = semanticGroups.findIndex((words) =>
    words.some((word) => terms.includes(word)),
  );
  vector[
    group < 0
      ? 100 +
        (createHash('sha256').update(input).digest().readUInt16BE(0) % 1400)
      : group
  ] = 1;
  // Deterministic perturbation avoids an entire fixture group having identical distances.
  vector[1500 + (createHash('sha256').update(input).digest()[0]! % 36)] = 0.01;
  return vector;
}
export class FakeEmbeddingProvider implements EmbeddingProvider {
  calls: EmbeddingRequest[] = [];
  handle?: (
    request: EmbeddingRequest,
    signal: AbortSignal,
  ) => Promise<EmbeddingResult>;
  async embed(
    request: EmbeddingRequest,
    signal: AbortSignal,
  ): Promise<EmbeddingResult> {
    this.calls.push(request);
    if (this.handle) return this.handle(request, signal);
    return {
      vector: fakeVector(request.input),
      model: request.model,
      dimensions: 1536,
    };
  }
}
