import { calculateCostUsd } from '@promptlab/shared';
import { env } from '../config/env.js';
import type { CallModelRequest, CallModelResponse, ProviderAdapter } from './types.js';

const ANTHROPIC_MODEL_MAP: Record<string, string> = {
  'claude-3-5-sonnet': 'claude-3-5-sonnet-latest',
  'claude-3-5-haiku': 'claude-3-5-haiku-latest',
};

export class AnthropicProviderAdapter implements ProviderAdapter {
  readonly provider = 'anthropic' as const;

  isConfigured(): boolean {
    return Boolean(env.ANTHROPIC_API_KEY && env.ANTHROPIC_API_KEY.trim().length > 10);
  }

  async call(req: CallModelRequest): Promise<CallModelResponse> {
    const start = Date.now();
    const systemMsg = req.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n');
    const nonSystem = req.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: ANTHROPIC_MODEL_MAP[req.model] ?? req.model,
        max_tokens: req.params?.maxTokens ?? 512,
        temperature: req.params?.temperature ?? 0.2,
        ...(systemMsg ? { system: systemMsg } : {}),
        messages: nonSystem,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      const err = new Error(
        `Anthropic API error (${res.status}): ${text.slice(0, 240)}`,
      ) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }

    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };

    const latencyMs = Date.now() - start;
    const output = (data.content ?? [])
      .filter((c) => c.type === 'text')
      .map((c) => c.text ?? '')
      .join('');
    const inputTokens = data.usage?.input_tokens ?? Math.ceil(JSON.stringify(req.messages).length / 4);
    const outputTokens = data.usage?.output_tokens ?? Math.ceil(output.length / 4);

    return {
      output,
      latencyMs,
      inputTokens,
      outputTokens,
      costUsd: calculateCostUsd(req.model, inputTokens, outputTokens),
      raw: data,
      usedMock: false,
    };
  }
}
