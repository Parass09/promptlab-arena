import { Router } from 'express';
import mongoose from 'mongoose';
import {
  createProjectSchema,
  updateProjectSchema,
  type CreateProjectInput,
  type UpdateProjectInput,
} from '@promptlab/shared';
import { ProjectModel } from '../models/Project.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';

export const projectsRouter = Router();

projectsRouter.use(requireAuth);

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `workspace-${Date.now().toString(36)}`;
}

projectsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const projects = await ProjectModel.find({ ownerId: req.user!._id }).sort({ createdAt: -1 });
    res.json({ projects: projects.map((p) => p.toDTO()) });
  } catch (err) {
    next(err);
  }
});

projectsRouter.post(
  '/',
  validateBody(createProjectSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = req.body as CreateProjectInput;
      let slug = slugify(body.name);
      const conflict = await ProjectModel.findOne({ ownerId: req.user!._id, slug });
      if (conflict) {
        slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      }

      const project = await ProjectModel.create({
        ownerId: req.user!._id,
        slug,
        name: body.name,
        description: body.description ?? '',
        environment: body.environment ?? 'production',
        defaultGateThreshold: body.defaultGateThreshold ?? 0.8,
        maxRegressionPct: body.maxRegressionPct ?? 10,
      });

      res.status(201).json({ project: project.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid project identifier');
    }

    const project = await ProjectModel.findOne({ _id: id, ownerId: req.user!._id });
    if (!project) {
      throw new AppError(404, 'NOT_FOUND', 'Project not found');
    }

    res.json({ project: project.toDTO() });
  } catch (err) {
    next(err);
  }
});

projectsRouter.patch(
  '/:id',
  validateBody(updateProjectSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid project identifier');
      }

      const updates = req.body as UpdateProjectInput;
      const project = await ProjectModel.findOneAndUpdate(
        { _id: id, ownerId: req.user!._id },
        { $set: updates },
        { new: true, runValidators: true },
      );

      if (!project) {
        throw new AppError(404, 'NOT_FOUND', 'Project not found');
      }

      res.json({ project: project.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid project identifier');
    }

    const deleted = await ProjectModel.findOneAndDelete({ _id: id, ownerId: req.user!._id });
    if (!deleted) {
      throw new AppError(404, 'NOT_FOUND', 'Project not found');
    }

    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});
