import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { RunDTO, RunModelSpec, RunStatus, RunSummaryDTO } from '@promptlab/shared';

export interface RunDocument extends Document {
  projectId: Types.ObjectId;
  promptId: Types.ObjectId;
  promptName: string;
  promptSlug: string;
  promptVersion: number;
  promptLabel: string;
  datasetId: Types.ObjectId;
  datasetName: string;
  models: RunModelSpec[];
  evaluatorIds: Types.ObjectId[];
  repeatCount: number;
  status: RunStatus;
  totalCells: number;
  completedCells: number;
  executionMode: 'bullmq' | 'local';
  summary: RunSummaryDTO;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  toDTO(): RunDTO;
}

const runSchema = new Schema<RunDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    promptId: { type: Schema.Types.ObjectId, ref: 'Prompt', required: true },
    promptName: { type: String, required: true },
    promptSlug: { type: String, required: true },
    promptVersion: { type: Number, required: true },
    promptLabel: { type: String, required: true },
    datasetId: { type: Schema.Types.ObjectId, ref: 'Dataset', required: true },
    datasetName: { type: String, required: true },
    models: [
      {
        provider: {
          type: String,
          enum: ['openai', 'anthropic', 'gemini', 'mock'],
          required: true,
        },
        model: { type: String, required: true },
        _id: false,
      },
    ],
    evaluatorIds: [{ type: Schema.Types.ObjectId, ref: 'EvaluatorConfig' }],
    repeatCount: { type: Number, min: 1, max: 5, default: 1 },
    status: {
      type: String,
      enum: ['queued', 'running', 'completed', 'failed', 'cancelled'],
      default: 'queued',
    },
    totalCells: { type: Number, default: 0 },
    completedCells: { type: Number, default: 0 },
    executionMode: { type: String, enum: ['bullmq', 'local'], default: 'local' },
    summary: {
      type: Schema.Types.Mixed,
      default: () => ({
        avgScore: 0,
        passRate: 0,
        totalCostUsd: 0,
        avgLatencyMs: 0,
        p95LatencyMs: 0,
        perModel: [],
      }),
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

runSchema.index({ projectId: 1, createdAt: -1 });
runSchema.index({ projectId: 1, promptId: 1, promptVersion: 1 });

runSchema.methods.toDTO = function toDTO(): RunDTO {
  const sum = (this.summary ?? {}) as Partial<RunSummaryDTO>;
  return {
    id: this._id.toString(),
    projectId: this.projectId.toString(),
    promptId: this.promptId.toString(),
    promptName: this.promptName,
    promptSlug: this.promptSlug,
    promptVersion: this.promptVersion,
    promptLabel: this.promptLabel,
    datasetId: this.datasetId.toString(),
    datasetName: this.datasetName,
    models: this.models,
    evaluatorIds: (this.evaluatorIds ?? []).map((id: Types.ObjectId) => id.toString()),
    repeatCount: this.repeatCount,
    status: this.status,
    totalCells: this.totalCells,
    completedCells: this.completedCells,
    executionMode: this.executionMode,
    summary: {
      avgScore: sum.avgScore ?? 0,
      passRate: sum.passRate ?? 0,
      totalCostUsd: sum.totalCostUsd ?? 0,
      avgLatencyMs: sum.avgLatencyMs ?? 0,
      p95LatencyMs: sum.p95LatencyMs ?? 0,
      perModel: sum.perModel ?? [],
    },
    startedAt: this.startedAt ? this.startedAt.toISOString() : null,
    completedAt: this.completedAt ? this.completedAt.toISOString() : null,
    createdAt: this.createdAt.toISOString(),
  };
};

export const RunModel = mongoose.model<RunDocument>('Run', runSchema);
