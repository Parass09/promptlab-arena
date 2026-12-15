import { Router } from 'express';
import mongoose from 'mongoose';
import {
  createEvaluatorSchema,
  testEmbeddingSchema,
  testJudgeSchema,
  updateEvaluatorSchema,
  type CreateEvaluatorInput,
  type TestEmbeddingInput,
  type TestJudgeInput,
  type UpdateEvaluatorInput,
} from '@promptlab/shared';
import { ProjectModel } from '../models/Project.js';
import { EvaluatorConfigModel } from '../models/EvaluatorConfig.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import { runJudgeTest } from '../evaluators/llmJudge.js';
import { computeEmbeddingSimilarity } from '../evaluators/embedding.js';

export const evaluatorsRouter = Router({ mergeParams: true });

evaluatorsRouter.use(requireAuth);

async function assertProject(req: AuthenticatedRequest) {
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

evaluatorsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const evaluators = await EvaluatorConfigModel.find({ projectId: project._id }).sort({
      createdAt: -1,
    });
    res.json({ evaluators: evaluators.map((e) => e.toDTO()) });
  } catch (err) {
    next(err);
  }
});

evaluatorsRouter.post(
  '/',
  validateBody(createEvaluatorSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProject(req);
      const body = req.body as CreateEvaluatorInput;

      const evaluator = await EvaluatorConfigModel.create({
        projectId: project._id,
        name: body.name,
        type: body.type,
        description: body.description ?? '',
        threshold: body.threshold ?? 0.75,
        weight: body.weight ?? 1,
        enabled: body.enabled ?? true,
        config: body.config ?? {},
      });

      res.status(201).json({ evaluator: evaluator.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

evaluatorsRouter.post(
  '/test-judge',
  validateBody(testJudgeSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      await assertProject(req);
      const body = req.body as TestJudgeInput;
      const verdict = await runJudgeTest(body);
      res.json({ verdict });
    } catch (err) {
      next(err);
    }
  },
);

evaluatorsRouter.post(
  '/test-embedding',
  validateBody(testEmbeddingSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      await assertProject(req);
      const body = req.body as TestEmbeddingInput;
      const outcome = await computeEmbeddingSimilarity(body.output, body.expectedOutput);
      res.json({
        result: {
          similarity: outcome.similarity,
          passed: outcome.similarity >= body.threshold,
          threshold: body.threshold,
          usedMock: outcome.usedMock,
          reasoning: outcome.reasoning,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

evaluatorsRouter.patch(
  '/:evaluatorId',
  validateBody(updateEvaluatorSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProject(req);
      const evaluatorId = String(req.params.evaluatorId);
      if (!mongoose.isValidObjectId(evaluatorId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid evaluator identifier');
      }

      const body = req.body as UpdateEvaluatorInput;
      const updated = await EvaluatorConfigModel.findOneAndUpdate(
        { _id: evaluatorId, projectId: project._id },
        { $set: body },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new AppError(404, 'EVALUATOR_NOT_FOUND', 'Evaluator not found');
      }

      res.json({ evaluator: updated.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

evaluatorsRouter.delete('/:evaluatorId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const evaluatorId = String(req.params.evaluatorId);
    if (!mongoose.isValidObjectId(evaluatorId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid evaluator identifier');
    }

    const deleted = await EvaluatorConfigModel.findOneAndDelete({
      _id: evaluatorId,
      projectId: project._id,
    });
    if (!deleted) {
      throw new AppError(404, 'EVALUATOR_NOT_FOUND', 'Evaluator not found');
    }

    res.json({ ok: true, id: evaluatorId });
  } catch (err) {
    next(err);
  }
});
