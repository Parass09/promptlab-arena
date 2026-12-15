import type { ProviderId } from '@promptlab/shared';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CallModelParams {
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json';
}

export interface CallModelRequest {
  provider: ProviderId;
  model: string;
  messages: ChatMessage[];
  params?: CallModelParams;
}

export interface CallModelResponse {
  output: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  raw: unknown;
  usedMock: boolean;
}

export interface ProviderAdapter {
  readonly provider: ProviderId;
  isConfigured(): boolean;
  call(req: CallModelRequest): Promise<CallModelResponse>;
}
