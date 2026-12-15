import { Router } from 'express';
import mongoose from 'mongoose';
import {
  createDatasetSchema,
  generateCasesSchema,
  importDatasetCasesSchema,
  testCaseInputSchema,
  updateDatasetSchema,
  updateTestCaseSchema,
  type CreateDatasetInput,
  type GenerateCasesInput,
  type ImportDatasetCasesInput,
  type TestCaseInput,
  type UpdateDatasetInput,
  type UpdateTestCaseInput,
} from '@promptlab/shared';
import { ProjectModel } from '../models/Project.js';
import { DatasetModel } from '../models/Dataset.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateSyntheticTestCases, parseImportedCases } from '../services/datasetImport.js';

export const datasetsRouter = Router({ mergeParams: true });

datasetsRouter.use(requireAuth);

async function assertProjectAccess(req: AuthenticatedRequest) {
  const projectId = String(req.params.projectId);
  if (!mongoose.isValidObjectId(projectId)) {
    throw new AppError(400, 'INVALID_PROJECT_ID', 'Invalid project identifier');
  }
  const project = await ProjectModel.findOne({ _id: projectId, ownerId: req.user!._id });
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
  }
  return project;
}

async function getDatasetOrThrow(projectId: mongoose.Types.ObjectId, datasetId: string) {
  if (!mongoose.isValidObjectId(datasetId)) {
    throw new AppError(400, 'INVALID_ID', 'Invalid dataset identifier');
  }
  const dataset = await DatasetModel.findOne({ _id: datasetId, projectId });
  if (!dataset) {
    throw new AppError(404, 'DATASET_NOT_FOUND', 'Dataset not found');
  }
  return dataset;
}

datasetsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProjectAccess(req);
    const datasets = await DatasetModel.find({ projectId: project._id }).sort({ createdAt: -1 });
    res.json({ datasets: datasets.map((d) => d.toDTO()) });
  } catch (err) {
    next(err);
  }
});

datasetsRouter.post(
  '/',
  validateBody(createDatasetSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const body = req.body as CreateDatasetInput;

      const dataset = await DatasetModel.create({
        projectId: project._id,
        name: body.name,
        description: body.description ?? '',
        tags: body.tags ?? [],
        testCases: (body.testCases ?? []).map((tc) => ({
          name: tc.name,
          input: tc.input,
          expectedOutput: tc.expectedOutput ?? '',
          tags: tc.tags ?? [],
          createdAt: new Date(),
        })),
      });

      const datasetCount = await DatasetModel.countDocuments({ projectId: project._id });
      await ProjectModel.updateOne(
        { _id: project._id },
        { $set: { 'stats.datasetCount': datasetCount } },
      );

      res.status(201).json({ dataset: dataset.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.get('/:datasetId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProjectAccess(req);
    const dataset = await getDatasetOrThrow(project._id as mongoose.Types.ObjectId, String(req.params.datasetId));
    res.json({ dataset: dataset.toDTO() });
  } catch (err) {
    next(err);
  }
});

datasetsRouter.patch(
  '/:datasetId',
  validateBody(updateDatasetSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const dataset = await getDatasetOrThrow(project._id as mongoose.Types.ObjectId, String(req.params.datasetId));
      const body = req.body as UpdateDatasetInput;

      if (body.name !== undefined) dataset.name = body.name;
      if (body.description !== undefined) dataset.description = body.description;
      if (body.tags !== undefined) dataset.tags = body.tags;

      await dataset.save();
      res.json({ dataset: dataset.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

datasetsRouter.delete('/:datasetId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProjectAccess(req);
    const datasetId = String(req.params.datasetId);
    if (!mongoose.isValidObjectId(datasetId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid dataset identifier');
    }
    const deleted = await DatasetModel.findOneAndDelete({ _id: datasetId, projectId: project._id });
    if (!deleted) {
      throw new AppError(404, 'DATASET_NOT_FOUND', 'Dataset not found');
    }

    const datasetCount = await DatasetModel.countDocuments({ projectId: project._id });
    await ProjectModel.updateOne(
      { _id: project._id },
      { $set: { 'stats.datasetCount': datasetCount } },
    );

    res.json({ ok: true, id: datasetId });
  } catch (err) {
    next(err);
  }
});

// Add single test case
datasetsRouter.post(
  '/:datasetId/test-cases',
  validateBody(testCaseInputSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const dataset = await getDatasetOrThrow(project._id as mongoose.Types.ObjectId, String(req.params.datasetId));
      const body = req.body as TestCaseInput;

      dataset.testCases.push({
        name: body.name,
        input: body.input,
        expectedOutput: body.expectedOutput ?? '',
        tags: body.tags ?? [],
        createdAt: new Date(),
      } as never);
      await dataset.save();

      res.status(201).json({ dataset: dataset.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

// Inline update a test case
datasetsRouter.patch(
  '/:datasetId/test-cases/:caseId',
  validateBody(updateTestCaseSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const dataset = await getDatasetOrThrow(project._id as mongoose.Types.ObjectId, String(req.params.datasetId));
      const caseId = String(req.params.caseId);
      const target = dataset.testCases.id(caseId);
      if (!target) {
        throw new AppError(404, 'TEST_CASE_NOT_FOUND', 'Test case not found');
      }

      const body = req.body as UpdateTestCaseInput;
      if (body.name !== undefined) target.name = body.name;
      if (body.input !== undefined) {
        target.input = body.input;
        dataset.markModified('testCases');
      }
      if (body.expectedOutput !== undefined) target.expectedOutput = body.expectedOutput;
      if (body.tags !== undefined) target.tags = body.tags;

      await dataset.save();
      res.json({ dataset: dataset.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

// Delete a test case
datasetsRouter.delete('/:datasetId/test-cases/:caseId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProjectAccess(req);
    const dataset = await getDatasetOrThrow(project._id as mongoose.Types.ObjectId, String(req.params.datasetId));
    const caseId = String(req.params.caseId);
    const target = dataset.testCases.id(caseId);
    if (!target) {
      throw new AppError(404, 'TEST_CASE_NOT_FOUND', 'Test case not found');
    }

    target.deleteOne();
    await dataset.save();
    res.json({ dataset: dataset.toDTO() });
  } catch (err) {
    next(err);
  }
});

// Bulk CSV/JSON import
datasetsRouter.post(
  '/:datasetId/import',
  validateBody(importDatasetCasesSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const dataset = await getDatasetOrThrow(project._id as mongoose.Types.ObjectId, String(req.params.datasetId));
      const body = req.body as ImportDatasetCasesInput;

      const imported = parseImportedCases(body.format, body.payload);
      for (const tc of imported) {
        dataset.testCases.push({
          name: tc.name,
          input: tc.input,
          expectedOutput: tc.expectedOutput ?? '',
          tags: tc.tags ?? [],
          createdAt: new Date(),
        } as never);
      }
      await dataset.save();

      res.status(201).json({
        importedCount: imported.length,
        dataset: dataset.toDTO(),
      });
    } catch (err) {
      next(err);
    }
  },
);

// AI-generate edge cases & adversarial cases from existing seeds
datasetsRouter.post(
  '/:datasetId/generate',
  validateBody(generateCasesSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const dataset = await getDatasetOrThrow(project._id as mongoose.Types.ObjectId, String(req.params.datasetId));
      const body = req.body as GenerateCasesInput;

      const existingDTO = dataset.toDTO().testCases;
      const { cases, usedMock } = await generateSyntheticTestCases(existingDTO, body);

      for (const tc of cases) {
        dataset.testCases.push({
          name: tc.name,
          input: tc.input,
          expectedOutput: tc.expectedOutput ?? '',
          tags: tc.tags ?? [],
          createdAt: new Date(),
        } as never);
      }
      await dataset.save();

      res.status(201).json({
        generatedCount: cases.length,
        usedMock,
        dataset: dataset.toDTO(),
      });
    } catch (err) {
      next(err);
    }
  },
);
