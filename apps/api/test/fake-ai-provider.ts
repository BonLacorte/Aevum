import {
  ProviderFailure,
  type AIProvider,
  type ConversationRequest,
  type ProviderEvent,
  type ProviderResult,
} from '../src/generation/ai-provider';
export type FakeStep =
  | { text: string }
  | { failure: string; retryable?: boolean }
  | { wait: Promise<void> }
  | { complete: Partial<ProviderResult> };
export function barrier() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}
export class FakeAIProvider implements AIProvider {
  available = true;
  calls: ConversationRequest[] = [];
  aborted = 0;
  scripts: FakeStep[][] = [];
  async *streamConversation(
    request: ConversationRequest,
    signal: AbortSignal,
  ): AsyncIterable<ProviderEvent> {
    this.calls.push(request);
    let text = '';
    const steps = this.scripts.shift() ?? [
      { text: 'A local test response.' },
      { complete: {} },
    ];
    for (const step of steps) {
      if (signal.aborted) {
        this.aborted++;
        throw new ProviderFailure('AI_CANCELLED');
      }
      if ('wait' in step) {
        await new Promise<void>((resolve, reject) => {
          const abort = () => {
            this.aborted++;
            reject(new ProviderFailure('AI_CANCELLED'));
          };
          signal.addEventListener('abort', abort, { once: true });
          void step.wait
            .then(resolve)
            .finally(() => signal.removeEventListener('abort', abort));
        });
      } else if ('text' in step) {
        text += step.text;
        yield { type: 'text_delta', text: step.text };
      } else if ('failure' in step)
        throw new ProviderFailure(step.failure, step.retryable);
      else
        yield {
          type: 'result',
          result: {
            text,
            provider: 'openai',
            model: request.model,
            providerResponseId: 'fixture-response',
            inputTokens: 20,
            outputTokens: 10,
            totalTokens: 30,
            reasoningTokens: 2,
            cachedInputTokens: 0,
            ...step.complete,
          },
        };
    }
  }
}
