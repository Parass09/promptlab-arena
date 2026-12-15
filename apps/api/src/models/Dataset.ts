import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { DatasetDTO, TestCaseDTO } from '@promptlab/shared';

export interface TestCaseSubdoc {
  _id: Types.ObjectId;
  name: string;
  input: Record<string, string>;
  expectedOutput: string;
  tags: string[];
  createdAt: Date;
}

export interface DatasetDocument extends Document {
  projectId: Types.ObjectId;
  name: string;
  description: string;
  tags: string[];
  testCases: Types.DocumentArray<TestCaseSubdoc & Document>;
  createdAt: Date;
  updatedAt: Date;
  toDTO(): DatasetDTO;
}

const testCaseSchema = new Schema<TestCaseSubdoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    input: { type: Schema.Types.Mixed, required: true },
    expectedOutput: { type: String, default: '' },
    tags: { type: [String], default: [] },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const datasetSchema = new Schema<DatasetDocument>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 90 },
    description: { type: String, default: '', maxlength: 400 },
    tags: { type: [String], default: [] },
    testCases: { type: [testCaseSchema], default: [] },
  },
  { timestamps: true },
);

datasetSchema.index({ projectId: 1, createdAt: -1 });

datasetSchema.methods.toDTO = function toDTO(): DatasetDTO {
  const cases: TestCaseDTO[] = this.testCases.map((tc: TestCaseSubdoc) => {
    const rawInput = tc.input && typeof tc.input === 'object' ? tc.input : {};
    const normalizedInput: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawInput)) {
      normalizedInput[k] = v === undefined || v === null ? '' : String(v);
    }
    return {
      id: tc._id.toString(),
      name: tc.name,
      input: normalizedInput,
      expectedOutput: tc.expectedOutput ?? '',
      tags: Array.isArray(tc.tags) ? tc.tags : [],
      createdAt: (tc.createdAt instanceof Date ? tc.createdAt : new Date(tc.createdAt)).toISOString(),
    };
  });

  return {
    id: this._id.toString(),
    projectId: this.projectId.toString(),
    name: this.name,
    description: this.description,
    tags: this.tags,
    testCaseCount: cases.length,
    testCases: cases,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const DatasetModel = mongoose.model<DatasetDocument>('Dataset', datasetSchema);
