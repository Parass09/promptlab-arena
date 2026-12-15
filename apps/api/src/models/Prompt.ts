import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ModelConfigDTO, PromptDTO, PromptVersionDTO } from '@promptlab/shared';

export interface PromptVersionSubdoc {
  version: number;
  label: string;
  systemPrompt: string;
  template: string;
  detectedVariables: string[];
  modelConfig: ModelConfigDTO;
  commitMessage: string;
  authorId?: Types.ObjectId;
  authorName: string;
  createdAt: Date;
}

export interface PromptDocument extends Document {
  projectId: Types.ObjectId;
  slug: string;
  name: string;
  description: string;
  latestVersion: number;
  versions: PromptVersionSubdoc[];
  createdAt: Date;
  updatedAt: Date;
  toDTO(): PromptDTO;
}

const promptVersionSchema = new Schema<PromptVersionSubdoc>(
  {
    version: { type: Number, required: true },
    label: { type: String, required: true },
    systemPrompt: { type: String, default: '' },
    template: { type: String, required: true },
    detectedVariables: { type: [String], default: [] },
    modelConfig: {
      provider: {
        type: String,
        enum: ['openai', 'anthropic', 'gemini', 'mock'],
        default: 'openai',
      },
      model: { type: String, default: 'gpt-4o' },
      temperature: { type: Number, default: 0.2 },
      maxTokens: { type: Number, default: 512 },
    },
    commitMessage: { type: String, required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User' },
    authorName: { type: String, default: 'Operator' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const promptSchema = new Schema<PromptDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true, maxlength: 90 },
    description: { type: String, default: '', maxlength: 400 },
    latestVersion: { type: Number, default: 1 },
    versions: { type: [promptVersionSchema], default: [] },
  },
  { timestamps: true },
);

promptSchema.index({ projectId: 1, slug: 1 }, { unique: true });
promptSchema.index({ projectId: 1, updatedAt: -1 });

promptSchema.methods.toDTO = function toDTO(): PromptDTO {
  return {
    id: this._id.toString(),
    projectId: this.projectId.toString(),
    slug: this.slug,
    name: this.name,
    description: this.description,
    latestVersion: this.latestVersion,
    versions: this.versions.map(
      (v: PromptVersionSubdoc): PromptVersionDTO => ({
        version: v.version,
        label: v.label,
        systemPrompt: v.systemPrompt,
        template: v.template,
        detectedVariables: v.detectedVariables,
        modelConfig: {
          provider: v.modelConfig?.provider ?? 'openai',
          model: v.modelConfig?.model ?? 'gpt-4o',
          temperature: v.modelConfig?.temperature ?? 0.2,
          maxTokens: v.modelConfig?.maxTokens ?? 512,
        },
        commitMessage: v.commitMessage,
        authorName: v.authorName,
        createdAt: (v.createdAt instanceof Date ? v.createdAt : new Date(v.createdAt)).toISOString(),
      }),
    ),
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const PromptModel = mongoose.model<PromptDocument>('Prompt', promptSchema);
