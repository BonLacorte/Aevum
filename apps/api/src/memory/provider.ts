import { Inject, Injectable, Optional } from '@nestjs/common';
import OpenAI from 'openai';
import { MEMORY_ENV, type MemoryEnvironment } from './config';
import { MemoryFailure, OUTCOMES, extractionSchema } from './domain';
import {
  EXTRACTION_PROMPT,
  RECONCILIATION_PROMPT,
  JOURNAL_EXTRACTION_PROMPT,
  JOURNAL_RECONCILIATION_PROMPT,
} from './prompts';

export const MEMORY_EXTRACTION_PROVIDER = Symbol('MEMORY_EXTRACTION_PROVIDER');
export const MEMORY_RECONCILIATION_PROVIDER = Symbol(
  'MEMORY_RECONCILIATION_PROVIDER',
);
export const MEMORY_FETCH = Symbol('MEMORY_FETCH');
export interface MemoryProviderRequest {
  sourceKind?: 'USER_MESSAGE' | 'USER_JOURNAL';
  model: string;
  input: unknown;
}
export interface MemoryExtractionProvider {
  extract(
    request: MemoryProviderRequest,
    signal: AbortSignal,
  ): Promise<unknown>;
}
export interface MemoryReconciliationProvider {
  reconcile(
    request: MemoryProviderRequest,
    signal: AbortSignal,
  ): Promise<unknown>;
}
export const reconciliationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['decisions'],
  properties: {
    decisions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'candidateIndex',
          'outcome',
          'targetMemoryId',
          'targetCandidateIndex',
          'supersedesMemoryId',
        ],
        properties: {
          candidateIndex: { type: 'integer', minimum: 0 },
          outcome: { type: 'string', enum: OUTCOMES },
          targetMemoryId: { type: ['string', 'null'] },
          targetCandidateIndex: { type: ['integer', 'null'], minimum: 0 },
          supersedesMemoryId: { type: ['string', 'null'] },
        },
      },
    },
  },
};
@Injectable()
export class OpenAIMemoryProvider
  implements MemoryExtractionProvider, MemoryReconciliationProvider
{
  private client?: OpenAI;
  constructor(
    @Inject(MEMORY_ENV) private env: MemoryEnvironment,
    @Optional() @Inject(MEMORY_FETCH) fetcher?: typeof fetch,
  ) {
    if (env.key)
      this.client = new OpenAI({
        apiKey: env.key,
        maxRetries: 0,
        timeout: env.providerMs,
        logLevel: 'off',
        fetch: fetcher,
      });
  }
  extract(request: MemoryProviderRequest, signal: AbortSignal) {
    return this.call(
      request,
      signal,
      request.sourceKind === 'USER_JOURNAL'
        ? JOURNAL_EXTRACTION_PROMPT
        : EXTRACTION_PROMPT,
      request.sourceKind === 'USER_JOURNAL'
        ? 'memory_extraction_v2'
        : 'memory_extraction_v1',
      extractionSchema(this.env),
    );
  }
  reconcile(request: MemoryProviderRequest, signal: AbortSignal) {
    return this.call(
      request,
      signal,
      request.sourceKind === 'USER_JOURNAL'
        ? JOURNAL_RECONCILIATION_PROMPT
        : RECONCILIATION_PROMPT,
      request.sourceKind === 'USER_JOURNAL'
        ? 'memory_reconciliation_v2'
        : 'memory_reconciliation_v1',
      {
        ...reconciliationSchema,
        properties: {
          decisions: {
            ...reconciliationSchema.properties.decisions,
            maxItems: this.env.candidates,
          },
        },
      },
    );
  }
  private async call(
    request: MemoryProviderRequest,
    signal: AbortSignal,
    instructions: string,
    name: string,
    schema: Record<string, unknown>,
  ): Promise<unknown> {
    if (!this.client) throw new MemoryFailure('MEMORY_PROVIDER_UNAVAILABLE');
    try {
      const response = await this.client.responses.create(
        {
          model: request.model,
          reasoning: { effort: this.env.reasoning },
          max_output_tokens: this.env.outputTokens,
          instructions,
          input: JSON.stringify(request.input),
          store: false,
          background: false,
          tools: [],
          tool_choice: 'none',
          truncation: 'disabled',
          text: { format: { type: 'json_schema', name, strict: true, schema } },
        },
        {
          signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(this.env.providerMs),
          ]),
        },
      );
      if (response.status !== 'completed')
        throw new MemoryFailure('MEMORY_OUTPUT_INCOMPLETE', true);
      if (
        response.output.some(
          (o) =>
            o.type === 'message' && o.content.some((p) => p.type === 'refusal'),
        )
      )
        throw new MemoryFailure('MEMORY_REFUSED');
      try {
        return JSON.parse(response.output_text) as unknown;
      } catch {
        throw new MemoryFailure('INVALID_MEMORY_JSON', true);
      }
    } catch (e) {
      if (e instanceof MemoryFailure) throw e;
      if (signal.aborted) throw new MemoryFailure('MEMORY_ABORTED', true);
      if (e instanceof OpenAI.APIError)
        throw new MemoryFailure(
          e.status === 401 || e.status === 403
            ? 'MEMORY_PROVIDER_UNAVAILABLE'
            : 'MEMORY_PROVIDER_FAILED',
          e.status === 429 || (e.status ?? 0) >= 500,
        );
      throw new MemoryFailure('MEMORY_PROVIDER_CONNECTION', true);
    }
  }
}
