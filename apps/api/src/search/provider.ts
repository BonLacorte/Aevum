import { Inject, Injectable, Optional } from '@nestjs/common';
import OpenAI from 'openai';
import { SEARCH_ENV, type SearchEnvironment } from './config';
export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');
export type EmbeddingRequest = {
  input: string;
  model: string;
  dimensions: number;
};
export type EmbeddingResult = {
  vector: number[];
  model: string;
  dimensions: number;
  inputTokens?: number;
};
export interface EmbeddingProvider {
  embed(
    request: EmbeddingRequest,
    signal: AbortSignal,
  ): Promise<EmbeddingResult>;
}
export class SearchFailure extends Error {
  constructor(
    public readonly code: string,
    public readonly retryable = false,
  ) {
    super(code);
  }
}
export function vectorLiteral(vector: number[], dimensions = 1536): string {
  if (
    vector.length !== dimensions ||
    vector.some((v) => !Number.isFinite(v)) ||
    !vector.some((v) => v !== 0)
  )
    throw new SearchFailure('EMBEDDING_INVALID_VECTOR');
  return `[${vector.join(',')}]`;
}
@Injectable()
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  private client?: OpenAI;
  constructor(
    @Inject(SEARCH_ENV) private env: SearchEnvironment,
    @Optional() @Inject('EMBEDDING_FETCH') transport?: typeof fetch,
  ) {
    if (!env.unavailable && env.key)
      this.client = new OpenAI({
        apiKey: env.key,
        baseURL: 'https://api.openai.com/v1',
        maxRetries: 0,
        logLevel: 'off',
        ...(transport ? { fetch: transport } : {}),
      });
  }
  async embed(
    request: EmbeddingRequest,
    signal: AbortSignal,
  ): Promise<EmbeddingResult> {
    if (!this.client)
      throw new SearchFailure(this.env.unavailable ?? 'EMBEDDING_UNAVAILABLE');
    try {
      const response = await this.client.embeddings.create(
        { ...request, encoding_format: 'float' },
        { signal },
      );
      const vector = response.data[0]?.embedding ?? [];
      vectorLiteral(vector, request.dimensions);
      if (response.data.length !== 1 || response.model !== request.model)
        throw new SearchFailure('EMBEDDING_INVALID_RESPONSE');
      return {
        vector,
        model: response.model,
        dimensions: vector.length,
        inputTokens: response.usage.prompt_tokens,
      };
    } catch (error) {
      if (error instanceof SearchFailure) throw error;
      throw new SearchFailure('EMBEDDING_PROVIDER_FAILED', true);
    }
  }
}
