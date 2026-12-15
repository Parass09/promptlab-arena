import { Router } from 'express';
import mongoose from 'mongoose';
import {
  createPromptSchema,
  createPromptVersionSchema,
  extractVariables,
  interpolateTemplate,
  playgroundRunSchema,
  type CreatePromptInput,
  type CreatePromptVersionInput,
  type PlaygroundRunInput,
} from '@promptlab/shared';
import { ProjectModel } from '../models/Project.js';
import { PromptModel } from '../models/Prompt.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import { callModel } from '../providers/index.js';

export const promptsRouter = Router({ mergeParams: true });

promptsRouter.use(requireAuth);

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return base || `prompt-${Date.now().toString(36)}`;
}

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

promptsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProjectAccess(req);
    const prompts = await PromptModel.find({ projectId: project._id }).sort({ updatedAt: -1 });
    res.json({ prompts: prompts.map((p) => p.toDTO()) });
  } catch (err) {
    next(err);
  }
});

promptsRouter.post(
  '/',
  validateBody(createPromptSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const body = req.body as CreatePromptInput;

      let slug = slugify(body.name);
      const existing = await PromptModel.findOne({ projectId: project._id, slug });
      if (existing) {
        slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      }

      const detectedVariables = extractVariables(body.systemPrompt, body.template);
      const prompt = await PromptModel.create({
        projectId: project._id,
        slug,
        name: body.name,
        description: body.description ?? '',
        latestVersion: 1,
        versions: [
          {
            version: 1,
            label: 'v1',
            systemPrompt: body.systemPrompt ?? '',
            template: body.template,
            detectedVariables,
            modelConfig: {
              provider: body.modelConfig?.provider ?? 'openai',
              model: body.modelConfig?.model ?? 'gpt-4o',
              temperature: body.modelConfig?.temperature ?? 0.2,
              maxTokens: body.modelConfig?.maxTokens ?? 512,
            },
            commitMessage: body.commitMessage ?? 'Initial prompt version',
            authorId: req.user!._id,
            authorName: req.user!.name,
            createdAt: new Date(),
          },
        ],
      });

      const promptCount = await PromptModel.countDocuments({ projectId: project._id });
      await ProjectModel.updateOne({ _id: project._id }, { $set: { 'stats.promptCount': promptCount } });

      res.status(201).json({ prompt: prompt.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

promptsRouter.get('/:promptId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProjectAccess(req);
    const promptId = String(req.params.promptId);
    if (!mongoose.isValidObjectId(promptId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid prompt identifier');
    }
    const prompt = await PromptModel.findOne({ _id: promptId, projectId: project._id });
    if (!prompt) {
      throw new AppError(404, 'PROMPT_NOT_FOUND', 'Prompt not found');
    }
    res.json({ prompt: prompt.toDTO() });
  } catch (err) {
    next(err);
  }
});

// Commit a new immutable version (v2, v3, ...)
promptsRouter.post(
  '/:promptId/versions',
  validateBody(createPromptVersionSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const promptId = String(req.params.promptId);
      if (!mongoose.isValidObjectId(promptId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid prompt identifier');
      }
      const prompt = await PromptModel.findOne({ _id: promptId, projectId: project._id });
      if (!prompt) {
        throw new AppError(404, 'PROMPT_NOT_FOUND', 'Prompt not found');
      }

      const body = req.body as CreatePromptVersionInput;
      const nextVersion = prompt.latestVersion + 1;
      const prev = prompt.versions[prompt.versions.length - 1];
      const detectedVariables = extractVariables(body.systemPrompt, body.template);

      prompt.versions.push({
        version: nextVersion,
        label: `v${nextVersion}`,
        systemPrompt: body.systemPrompt ?? '',
        template: body.template,
        detectedVariables,
        modelConfig: {
          provider: body.modelConfig?.provider ?? prev?.modelConfig.provider ?? 'openai',
          model: body.modelConfig?.model ?? prev?.modelConfig.model ?? 'gpt-4o',
          temperature: body.modelConfig?.temperature ?? prev?.modelConfig.temperature ?? 0.2,
          maxTokens: body.modelConfig?.maxTokens ?? prev?.modelConfig.maxTokens ?? 512,
        },
        commitMessage: body.commitMessage,
        authorId: req.user!._id,
        authorName: req.user!.name,
        createdAt: new Date(),
      });
      prompt.latestVersion = nextVersion;
      await prompt.save();

      res.status(201).json({ prompt: prompt.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

// Live single-shot Playground runner with strict {{variable}} interpolation validation
promptsRouter.post(
  '/:promptId/playground',
  validateBody(playgroundRunSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProjectAccess(req);
      const promptId = String(req.params.promptId);
      if (!mongoose.isValidObjectId(promptId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid prompt identifier');
      }
      const prompt = await PromptModel.findOne({ _id: promptId, projectId: project._id });
      if (!prompt) {
        throw new AppError(404, 'PROMPT_NOT_FOUND', 'Prompt not found');
      }

      const body = req.body as PlaygroundRunInput;
      const versionDoc =
        (body.version
          ? prompt.versions.find((v) => v.version === body.version)
          : prompt.versions[prompt.versions.length - 1]) ?? prompt.versions[0];

      const rawSystem = body.systemPrompt ?? versionDoc?.systemPrompt ?? '';
      const rawTemplate = body.template ?? versionDoc?.template ?? '';

      const sysInterp = interpolateTemplate(rawSystem, body.variables);
      const userInterp = interpolateTemplate(rawTemplate, body.variables);
      const allMissing = Array.from(
        new Set([...sysInterp.missingVariables, ...userInterp.missingVariables]),
      );

      if (allMissing.length > 0) {
        throw new AppError(
          400,
          'MISSING_VARIABLES',
          `Missing required prompt variables: ${allMissing.map((k) => `{{${k}}}`).join(', ')}`,
          { missingVariables: allMissing },
        );
      }

      const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
      if (sysInterp.rendered.trim()) {
        messages.push({ role: 'system', content: sysInterp.rendered });
      }
      messages.push({ role: 'user', content: userInterp.rendered });

      const result = await callModel({
        provider: body.provider,
        model: body.model,
        messages,
        params: {
          temperature: body.temperature,
          maxTokens: body.maxTokens,
        },
      });

      res.json({
        result: {
          renderedSystemPrompt: sysInterp.rendered,
          renderedUserPrompt: userInterp.rendered,
          provider: body.provider,
          model: body.model,
          usedMock: result.usedMock,
          output: result.output,
          latencyMs: result.latencyMs,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          costUsd: result.costUsd,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

promptsRouter.delete('/:promptId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProjectAccess(req);
    const promptId = String(req.params.promptId);
    if (!mongoose.isValidObjectId(promptId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid prompt identifier');
    }

    const deleted = await PromptModel.findOneAndDelete({ _id: promptId, projectId: project._id });
    if (!deleted) {
      throw new AppError(404, 'PROMPT_NOT_FOUND', 'Prompt not found');
    }

    const promptCount = await PromptModel.countDocuments({ projectId: project._id });
    await ProjectModel.updateOne({ _id: project._id }, { $set: { 'stats.promptCount': promptCount } });

    res.json({ ok: true, id: promptId });
  } catch (err) {
    next(err);
  }
});
