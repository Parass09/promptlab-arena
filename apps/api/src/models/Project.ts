import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ProjectDTO } from '@promptlab/shared';

export interface ProjectDocument extends Document {
  ownerId: Types.ObjectId;
  slug: string;
  name: string;
  description: string;
  environment: 'production' | 'staging' | 'sandbox';
  defaultGateThreshold: number;
  maxRegressionPct: number;
  stats: {
    promptCount: number;
    datasetCount: number;
    runCount: number;
    lastScore: number | null;
  };
  createdAt: Date;
  updatedAt: Date;
  toDTO(): ProjectDTO;
}

const projectSchema = new Schema<ProjectDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 400 },
    environment: {
      type: String,
      enum: ['production', 'staging', 'sandbox'],
      default: 'production',
    },
    defaultGateThreshold: { type: Number, min: 0, max: 1, default: 0.8 },
    maxRegressionPct: { type: Number, min: 0, max: 100, default: 10 },
    stats: {
      promptCount: { type: Number, default: 0 },
      datasetCount: { type: Number, default: 0 },
      runCount: { type: Number, default: 0 },
      lastScore: { type: Number, default: null },
    },
  },
  { timestamps: true },
);

projectSchema.index({ ownerId: 1, slug: 1 }, { unique: true });
projectSchema.index({ ownerId: 1, createdAt: -1 });

projectSchema.methods.toDTO = function toDTO(): ProjectDTO {
  return {
    id: this._id.toString(),
    slug: this.slug,
    name: this.name,
    description: this.description,
    environment: this.environment,
    defaultGateThreshold: this.defaultGateThreshold,
    maxRegressionPct: this.maxRegressionPct,
    ownerId: this.ownerId.toString(),
    stats: {
      promptCount: this.stats?.promptCount ?? 0,
      datasetCount: this.stats?.datasetCount ?? 0,
      runCount: this.stats?.runCount ?? 0,
      lastScore: this.stats?.lastScore ?? null,
    },
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const ProjectModel = mongoose.model<ProjectDocument>('Project', projectSchema);
