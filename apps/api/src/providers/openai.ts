import { calculateCostUsd } from '@promptlab/shared';
import { env } from '../config/env.js';
import type { CallModelRequest, CallModelResponse, ProviderAdapter } from './types.js';

export class OpenAIProviderAdapter implements ProviderAdapter {
  readonly provider = 'openai' as const;

  isConfigured(): boolean {
    return Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.trim().length > 10);
  }

  async call(req: CallModelRequest): Promise<CallModelResponse> {
    const start = Date.now();
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
        temperature: req.params?.temperature ?? 0.2,
        max_tokens: req.params?.maxTokens ?? 512,
        ...(req.params?.responseFormat === 'json'
          ? { response_format: { type: 'json_object' } }
          : {}),
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      const err = new Error(`OpenAI API error (${res.status}): ${text.slice(0, 240)}`) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const latencyMs = Date.now() - start;
    const output = data.choices?.[0]?.message?.content ?? '';
    const inputTokens = data.usage?.prompt_tokens ?? Math.ceil(JSON.stringify(req.messages).length / 4);
    const outputTokens = data.usage?.completion_tokens ?? Math.ceil(output.length / 4);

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
