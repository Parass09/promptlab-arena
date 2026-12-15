import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { EvaluatorConfigDTO, EvaluatorType } from '@promptlab/shared';

export interface EvaluatorConfigDocument extends Document {
  projectId: Types.ObjectId;
  name: string;
  type: EvaluatorType;
  description: string;
  threshold: number;
  weight: number;
  enabled: boolean;
  config: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  toDTO(): EvaluatorConfigDTO;
}

const evaluatorConfigSchema = new Schema<EvaluatorConfigDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: {
      type: String,
      enum: [
        'exact_match',
        'contains',
        'not_contains',
        'regex',
        'valid_json',
        'json_schema',
        'max_length',
        'embedding_similarity',
        'llm_judge',
      ],
      required: true,
    },
    description: { type: String, default: '', maxlength: 300 },
    threshold: { type: Number, min: 0, max: 1, default: 0.75 },
    weight: { type: Number, min: 0.1, max: 10, default: 1 },
    enabled: { type: Boolean, default: true },
    config: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

evaluatorConfigSchema.index({ projectId: 1, createdAt: -1 });

evaluatorConfigSchema.methods.toDTO = function toDTO(): EvaluatorConfigDTO {
  return {
    id: this._id.toString(),
    projectId: this.projectId.toString(),
    name: this.name,
    type: this.type,
    description: this.description,
    threshold: this.threshold,
    weight: this.weight,
    enabled: this.enabled,
    config: (this.config && typeof this.config === 'object' ? this.config : {}) as Record<
      string,
      unknown
    >,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const EvaluatorConfigModel = mongoose.model<EvaluatorConfigDocument>(
  'EvaluatorConfig',
  evaluatorConfigSchema,
);
