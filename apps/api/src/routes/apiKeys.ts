import { Router } from 'express';
import mongoose from 'mongoose';
import { createApiKeySchema, type CreateApiKeyInput } from '@promptlab/shared';
import { ProjectModel } from '../models/Project.js';
import { ApiKeyModel, generateRawApiKey } from '../models/ApiKey.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';

export const apiKeysRouter = Router({ mergeParams: true });

apiKeysRouter.use(requireAuth);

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

apiKeysRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const keys = await ApiKeyModel.find({ projectId: project._id }).sort({ createdAt: -1 });
    res.json({ apiKeys: keys.map((k) => k.toDTO()) });
  } catch (err) {
    next(err);
  }
});

apiKeysRouter.post(
  '/',
  validateBody(createApiKeySchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProject(req);
      const body = req.body as CreateApiKeyInput;
      const { rawKey, keyPrefix, keyHash } = generateRawApiKey();

      const keyDoc = await ApiKeyModel.create({
        projectId: project._id,
        ownerId: req.user!._id,
        name: body.name,
        keyPrefix,
        keyHash,
      });

      res.status(201).json({
        apiKey: keyDoc.toDTO(),
        rawKey,
      });
    } catch (err) {
      next(err);
    }
  },
);

apiKeysRouter.delete('/:keyId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const keyId = String(req.params.keyId);
    if (!mongoose.isValidObjectId(keyId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid API key identifier');
    }

    const deleted = await ApiKeyModel.findOneAndDelete({ _id: keyId, projectId: project._id });
    if (!deleted) {
      throw new AppError(404, 'API_KEY_NOT_FOUND', 'API key not found');
    }

    res.json({ ok: true, id: keyId });
  } catch (err) {
    next(err);
  }
});
