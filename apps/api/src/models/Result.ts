import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ProviderId, ResultDTO, ScoreDetailDTO } from '@promptlab/shared';

export interface ResultDocument extends Omit<Document, 'model'> {
  runId: Types.ObjectId;
  projectId: Types.ObjectId;
  testCaseId: string;
  testCaseName: string;
  input: Record<string, string>;
  expectedOutput: string;
  provider: ProviderId;
  model: string;
  attempt: number;
  output: string;
  usedMock: boolean;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  scores: Record<string, ScoreDetailDTO>;
  avgScore: number;
  passed: boolean;
  humanFeedback: 'up' | 'down' | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  toDTO(): ResultDTO;
}

const resultSchema = new Schema<ResultDocument>(
  {
    runId: { type: Schema.Types.ObjectId, ref: 'Run', required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    testCaseId: { type: String, required: true },
    testCaseName: { type: String, required: true },
    input: { type: Schema.Types.Mixed, default: {} },
    expectedOutput: { type: String, default: '' },
    provider: {
      type: String,
      enum: ['openai', 'anthropic', 'gemini', 'mock'],
      required: true,
    },
    model: { type: String, required: true },
    attempt: { type: Number, min: 1, default: 1 },
    output: { type: String, default: '' },
    usedMock: { type: Boolean, default: true },
    latencyMs: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    scores: { type: Schema.Types.Mixed, default: {} },
    avgScore: { type: Number, min: 0, max: 1, default: 0 },
    passed: { type: Boolean, default: false },
    humanFeedback: { type: String, enum: ['up', 'down', null], default: null },
    error: { type: String, default: null },
  },
  { timestamps: true },
);

resultSchema.index({ runId: 1, createdAt: 1 });
resultSchema.index({ projectId: 1, createdAt: -1 });
// Guarantees idempotency across retries
resultSchema.index({ runId: 1, testCaseId: 1, model: 1, attempt: 1 }, { unique: true });

resultSchema.methods.toDTO = function toDTO(): ResultDTO {
  return {
    id: this._id.toString(),
    runId: this.runId.toString(),
    projectId: this.projectId.toString(),
    testCaseId: this.testCaseId,
    testCaseName: this.testCaseName,
    input: (this.input && typeof this.input === 'object' ? this.input : {}) as Record<string, string>,
    expectedOutput: this.expectedOutput ?? '',
    provider: this.provider,
    model: this.model,
    attempt: this.attempt,
    output: this.output ?? '',
    usedMock: Boolean(this.usedMock),
    latencyMs: this.latencyMs ?? 0,
    inputTokens: this.inputTokens ?? 0,
    outputTokens: this.outputTokens ?? 0,
    costUsd: this.costUsd ?? 0,
    scores: (this.scores && typeof this.scores === 'object' ? this.scores : {}) as Record<
      string,
      ScoreDetailDTO
    >,
    avgScore: this.avgScore ?? 0,
    passed: Boolean(this.passed),
    humanFeedback: this.humanFeedback ?? null,
    error: this.error ?? null,
    createdAt: this.createdAt.toISOString(),
  };
};

export const ResultModel = mongoose.model<ResultDocument>('Result', resultSchema);
