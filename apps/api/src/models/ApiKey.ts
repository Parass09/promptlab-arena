import crypto from 'node:crypto';
import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ApiKeyDTO } from '@promptlab/shared';

export interface ApiKeyDocument extends Document {
  projectId: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  keyPrefix: string;
  keyHash: string;
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  toDTO(): ApiKeyDTO;
}

const apiKeySchema = new Schema<ApiKeyDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    keyPrefix: { type: String, required: true },
    keyHash: { type: String, required: true, unique: true, index: true },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

apiKeySchema.index({ projectId: 1, createdAt: -1 });

apiKeySchema.methods.toDTO = function toDTO(): ApiKeyDTO {
  return {
    id: this._id.toString(),
    projectId: this.projectId.toString(),
    name: this.name,
    keyPrefix: this.keyPrefix,
    lastUsedAt: this.lastUsedAt ? this.lastUsedAt.toISOString() : null,
    createdAt: this.createdAt.toISOString(),
  };
};

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function generateRawApiKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const secret = crypto.randomBytes(24).toString('hex');
  const rawKey = `pl_live_${secret}`;
  return {
    rawKey,
    keyPrefix: `${rawKey.slice(0, 14)}...`,
    keyHash: hashApiKey(rawKey),
  };
}

export const ApiKeyModel = mongoose.model<ApiKeyDocument>('ApiKey', apiKeySchema);
