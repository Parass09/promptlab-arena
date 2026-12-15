import { calculateCostUsd } from '@promptlab/shared';
import { env } from '../config/env.js';
import type { CallModelRequest, CallModelResponse, ProviderAdapter } from './types.js';

export class GeminiProviderAdapter implements ProviderAdapter {
  readonly provider = 'gemini' as const;

  isConfigured(): boolean {
    return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 10);
  }

  async call(req: CallModelRequest): Promise<CallModelResponse> {
    const start = Date.now();
    const systemMsg = req.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n');
    const contents = req.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(req.model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(systemMsg ? { systemInstruction: { parts: [{ text: systemMsg }] } } : {}),
        contents,
        generationConfig: {
          temperature: req.params?.temperature ?? 0.2,
          maxOutputTokens: req.params?.maxTokens ?? 512,
          ...(req.params?.responseFormat === 'json'
            ? { responseMimeType: 'application/json' }
            : {}),
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      const err = new Error(`Gemini API error (${res.status}): ${text.slice(0, 240)}`) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };

    const latencyMs = Date.now() - start;
    const output = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('');
    const inputTokens =
      data.usageMetadata?.promptTokenCount ?? Math.ceil(JSON.stringify(req.messages).length / 4);
    const outputTokens =
      data.usageMetadata?.candidatesTokenCount ?? Math.ceil(output.length / 4);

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
