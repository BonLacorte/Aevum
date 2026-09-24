import { Inject, Injectable, Optional } from '@nestjs/common';
import OpenAI from 'openai';
import { ENVIRONMENT, type Environment } from '../config/environment';
import {
  ProviderFailure,
  type AIProvider,
  type ConversationRequest,
  type ProviderEvent,
} from './ai-provider';

export const OPENAI_FETCH = Symbol('OPENAI_FETCH');
@Injectable()
export class OpenAIProvider implements AIProvider {
  readonly available: boolean;
  private readonly client?: OpenAI;
  constructor(
    @Inject(ENVIRONMENT) environment: Environment,
    @Optional() @Inject(OPENAI_FETCH) fetcher?: typeof globalThis.fetch,
  ) {
    this.available = Boolean(environment.openaiApiKey);
    if (environment.openaiApiKey)
      this.client = new OpenAI({
        apiKey: environment.openaiApiKey,
        maxRetries: 0,
        timeout: environment.aiOverallMs,
        logLevel: 'off',
        fetch: fetcher,
      });
  }

  async *streamConversation(
    request: ConversationRequest,
    signal: AbortSignal,
  ): AsyncIterable<ProviderEvent> {
    if (!this.client) throw new ProviderFailure('AI_PROVIDER_UNAVAILABLE');
    try {
      const { data: response, request_id: providerRequestId } =
        await this.client.responses
          .create(
            {
              model: request.model,
              reasoning: { effort: request.reasoning },
              max_output_tokens: request.maxOutputTokens,
              instructions: request.instructions,
              input: request.messages,
              store: false,
              stream: true,
              background: false,
              tools: [],
              tool_choice: 'none',
              truncation: 'disabled',
            },
            { signal },
          )
          .withResponse();
      let text = '';
      for await (const event of response) {
        if (signal.aborted) throw new ProviderFailure('AI_CANCELLED');
        switch (event.type) {
          case 'response.output_text.delta':
            text += event.delta;
            yield { type: 'text_delta', text: event.delta };
            break;
          case 'response.refusal.delta':
          case 'response.refusal.done':
            throw new ProviderFailure('AI_REFUSED');
          case 'response.incomplete':
            throw new ProviderFailure('AI_OUTPUT_INCOMPLETE');
          case 'response.failed':
            throw new ProviderFailure(
              'AI_GENERATION_FAILED',
              event.response.error?.code === 'server_error',
            );
          case 'error':
            throw new ProviderFailure(
              'AI_GENERATION_FAILED',
              event.code === 'server_error',
            );
          case 'response.completed': {
            const final = event.response;
            if (
              final.status !== 'completed' ||
              final.output.some(
                (item) => item.type !== 'message' && item.type !== 'reasoning',
              )
            )
              throw new ProviderFailure('AI_PROVIDER_PROTOCOL_ERROR');
            const parts = final.output.flatMap((item) =>
              item.type === 'message' ? item.content : [],
            );
            if (parts.some((part) => part.type === 'refusal'))
              throw new ProviderFailure('AI_REFUSED');
            const finalText = parts
              .map((part) => (part.type === 'output_text' ? part.text : ''))
              .join('');
            if (!finalText.trim())
              throw new ProviderFailure('AI_EMPTY_RESPONSE');
            if (finalText !== text)
              throw new ProviderFailure('AI_PROVIDER_PROTOCOL_ERROR');
            const usage = final.usage;
            yield {
              type: 'result',
              result: {
                text: finalText,
                provider: 'openai',
                model: final.model,
                providerResponseId: final.id,
                providerRequestId: providerRequestId ?? undefined,
                ...(usage
                  ? {
                      inputTokens: usage.input_tokens,
                      outputTokens: usage.output_tokens,
                      totalTokens: usage.total_tokens,
                      reasoningTokens:
                        usage.output_tokens_details.reasoning_tokens,
                      cachedInputTokens:
                        usage.input_tokens_details.cached_tokens,
                    }
                  : {}),
              },
            };
            return;
          }
        }
      }
      throw new ProviderFailure('AI_STREAM_INTERRUPTED', true);
    } catch (error) {
      if (signal.aborted) throw new ProviderFailure('AI_CANCELLED');
      if (error instanceof ProviderFailure) throw error;
      if (error instanceof OpenAI.APIConnectionError)
        throw new ProviderFailure('AI_PROVIDER_TEMPORARILY_UNAVAILABLE', true);
      if (error instanceof OpenAI.APIError) {
        const status = error.status;
        const transient =
          status === 408 ||
          status === 429 ||
          (status !== undefined && status >= 500);
        const retry = Number(error.headers?.get('retry-after'));
        throw new ProviderFailure(
          status === 401 || status === 403
            ? 'AI_PROVIDER_UNAVAILABLE'
            : transient
              ? 'AI_PROVIDER_TEMPORARILY_UNAVAILABLE'
              : 'AI_REQUEST_REJECTED',
          transient,
          Number.isFinite(retry) && retry > 0
            ? Math.min(retry * 1000, 30000)
            : undefined,
        );
      }
      throw new ProviderFailure('AI_GENERATION_FAILED');
    }
  }
}
