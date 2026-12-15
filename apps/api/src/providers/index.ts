import { MODEL_PRICING, type ProviderId, type ProviderStatusDTO } from '@promptlab/shared';
import { logger } from '../config/logger.js';
import { OpenAIProviderAdapter } from './openai.js';
import { AnthropicProviderAdapter } from './anthropic.js';
import { GeminiProviderAdapter } from './gemini.js';
import { MockProviderAdapter } from './mock.js';
import type { CallModelRequest, CallModelResponse, ProviderAdapter } from './types.js';

export * from './types.js';

const mockAdapter = new MockProviderAdapter();
const adapters: Record<ProviderId, ProviderAdapter> = {
  openai: new OpenAIProviderAdapter(),
  anthropic: new AnthropicProviderAdapter(),
  gemini: new GeminiProviderAdapter(),
  mock: mockAdapter,
};

// Simple per-provider concurrency limiter
class Semaphore {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly max: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

const limiters: Record<ProviderId, Semaphore> = {
  openai: new Semaphore(5),
  anthropic: new Semaphore(4),
  gemini: new Semaphore(6),
  mock: new Semaphore(16),
};

async function withExponentialBackoff<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      return await fn();
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const retryable = status === 429 || (status !== undefined && status >= 500) || status === undefined;
      if (!retryable || attempt >= maxAttempts) {
        throw err;
      }
      const delayMs = Math.min(4000, 300 * Math.pow(2, attempt - 1) + Math.random() * 150);
      logger.warn({ attempt, delayMs, err: (err as Error).message }, 'Provider call failed; retrying');
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

/**
 * Unified provider execution layer with auto-mock fallback, concurrency control, and exponential backoff.
 */
export async function callModel(req: CallModelRequest): Promise<CallModelResponse> {
  const adapter = adapters[req.provider] ?? mockAdapter;
  const effectiveAdapter = adapter.isConfigured() ? adapter : mockAdapter;
  const limiter = limiters[effectiveAdapter.provider];

  return limiter.run(() => withExponentialBackoff(() => effectiveAdapter.call(req)));
}

export function getProviderStatuses(): ProviderStatusDTO[] {
  const providers: ProviderId[] = ['openai', 'anthropic', 'gemini', 'mock'];
  return providers.map((provider) => {
    const configured = adapters[provider].isConfigured();
    return {
      provider,
      configured,
      mode: provider === 'mock' || !configured ? 'mock' : 'live',
      models: MODEL_PRICING.filter((m) => m.provider === provider),
    };
  });
}
