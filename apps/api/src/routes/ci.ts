import { Router } from 'express';
import mongoose from 'mongoose';
import {
  ciRunRequestSchema,
  interpolateTemplate,
  type CiRunRequestInput,
  type CiRunResponseDTO,
  type RunModelSpec,
} from '@promptlab/shared';
import { ApiKeyModel, hashApiKey } from '../models/ApiKey.js';
import { ProjectModel } from '../models/Project.js';
import { PromptModel } from '../models/Prompt.js';
import { DatasetModel } from '../models/Dataset.js';
import { EvaluatorConfigModel } from '../models/EvaluatorConfig.js';
import { RunModel } from '../models/Run.js';
import { ResultModel } from '../models/Result.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import { callModel } from '../providers/index.js';
import { runEvaluators } from '../evaluators/index.js';
import { computeRunSummary } from '../services/runEngine.js';
import { compareRunResults } from '../services/regression.js';
import { emitArenaEvent } from '../services/socketHub.js';

export const ciRouter = Router();

ciRouter.post('/run', validateBody(ciRunRequestSchema), async (req, res, next) => {
  try {
    const headerKey = req.headers['x-api-key'];
    const authHeader = req.headers.authorization;
    const rawKey =
      typeof headerKey === 'string' && headerKey.trim()
        ? headerKey.trim()
        : authHeader?.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : '';

    if (!rawKey) {
      throw new AppError(
        401,
        'API_KEY_REQUIRED',
        'Provide a valid API key via x-api-key or Authorization: Bearer <key>',
      );
    }

    const keyDoc = await ApiKeyModel.findOne({ keyHash: hashApiKey(rawKey) });
    if (!keyDoc) {
      throw new AppError(401, 'INVALID_API_KEY', 'API key is invalid or revoked');
    }

    keyDoc.lastUsedAt = new Date();
    await keyDoc.save();

    const body = req.body as CiRunRequestInput;

    // Resolve project and verify it matches the scoped API key
    const project = mongoose.isValidObjectId(body.project)
      ? await ProjectModel.findById(body.project)
      : await ProjectModel.findOne({ slug: body.project.toLowerCase(), ownerId: keyDoc.ownerId });

    if (!project || project._id.toString() !== keyDoc.projectId.toString()) {
      throw new AppError(
        403,
        'PROJECT_MISMATCH',
        'API key does not have access to the requested project',
      );
    }

    // Resolve prompt
    const prompt = mongoose.isValidObjectId(body.prompt)
      ? await PromptModel.findOne({ _id: body.prompt, projectId: project._id })
      : await PromptModel.findOne({ slug: body.prompt.toLowerCase(), projectId: project._id });
    if (!prompt) {
      throw new AppError(404, 'PROMPT_NOT_FOUND', `Prompt "${body.prompt}" not found`);
    }

    const targetVerNum =
      body.version === 'latest' ? prompt.latestVersion : Number(body.version);
    const versionDoc = prompt.versions.find((v) => v.version === targetVerNum);
    if (!versionDoc) {
      throw new AppError(404, 'VERSION_NOT_FOUND', `Prompt version v${targetVerNum} not found`);
    }

    // Resolve dataset (by id, name, or first dataset in project)
    const dataset = body.dataset
      ? mongoose.isValidObjectId(body.dataset)
        ? await DatasetModel.findOne({ _id: body.dataset, projectId: project._id })
        : await DatasetModel.findOne({ name: body.dataset, projectId: project._id })
      : await DatasetModel.findOne({ projectId: project._id }).sort({ createdAt: -1 });

    if (!dataset) {
      throw new AppError(404, 'DATASET_NOT_FOUND', 'No matching dataset found in project');
    }

    const dsDTO = dataset.toDTO();
    if (dsDTO.testCases.length === 0) {
      throw new AppError(400, 'EMPTY_DATASET', 'Dataset contains 0 test cases');
    }

    const models: RunModelSpec[] =
      body.models && body.models.length > 0
        ? body.models
        : [
            { provider: 'openai', model: 'gpt-4o' },
            { provider: 'anthropic', model: 'claude-3-5-sonnet' },
            { provider: 'gemini', model: 'gemini-2.5-pro' },
          ];

    const evalDocs = await EvaluatorConfigModel.find({ projectId: project._id, enabled: true });
    const evalSpecs = evalDocs.map((e) => {
      const dto = e.toDTO();
      return {
        id: dto.id,
        name: dto.name,
        type: dto.type,
        threshold: dto.threshold,
        weight: dto.weight,
        config: dto.config,
      };
    });

    const repeatCount = body.repeatCount ?? 1;
    const totalCells = dsDTO.testCases.length * models.length * repeatCount;

    const run = await RunModel.create({
      projectId: project._id,
      promptId: prompt._id,
      promptName: prompt.name,
      promptSlug: prompt.slug,
      promptVersion: versionDoc.version,
      promptLabel: versionDoc.label,
      datasetId: dataset._id,
      datasetName: dataset.name,
      models,
      evaluatorIds: evalDocs.map((e) => e._id),
      repeatCount,
      status: 'running',
      totalCells,
      completedCells: 0,
      executionMode: 'local',
      startedAt: new Date(),
    });

    // Execute all cells synchronously with bounded concurrency for deterministic CI exit
    const tasks: Array<{ tc: (typeof dsDTO.testCases)[number]; m: RunModelSpec; attempt: number }> = [];
    for (const tc of dsDTO.testCases) {
      for (const m of models) {
        for (let attempt = 1; attempt <= repeatCount; attempt++) {
          tasks.push({ tc, m, attempt });
        }
      }
    }

    let cursor = 0;
    const pool = Array.from({ length: Math.min(4, tasks.length) }, async () => {
      while (cursor < tasks.length) {
        const task = tasks[cursor++];
        if (!task) break;
        const { tc, m, attempt } = task;
        const sysI = interpolateTemplate(versionDoc.systemPrompt, tc.input, { allowEmptyString: true });
        const userI = interpolateTemplate(versionDoc.template, tc.input, { allowEmptyString: true });
        const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
        if (sysI.rendered.trim()) messages.push({ role: 'system', content: sysI.rendered });
        messages.push({ role: 'user', content: userI.rendered });

        let output = '';
        let usedMock = true;
        let latencyMs = 0;
        let inputTokens = 0;
        let outputTokens = 0;
        let costUsd = 0;
        let errorMsg: string | null = null;

        try {
          const r = await callModel({
            provider: m.provider,
            model: m.model,
            messages,
            params: {
              temperature: versionDoc.modelConfig.temperature,
              maxTokens: versionDoc.modelConfig.maxTokens,
            },
          });
          output = r.output;
          usedMock = r.usedMock;
          latencyMs = r.latencyMs;
          inputTokens = r.inputTokens;
          outputTokens = r.outputTokens;
          costUsd = r.costUsd;
        } catch (err) {
          errorMsg = (err as Error).message;
        }

        const evalRes = errorMsg
          ? { scores: {}, avgScore: 0, passed: false }
          : await runEvaluators(
              {
                output,
                expectedOutput: tc.expectedOutput,
                input: tc.input,
                renderedPrompt: userI.rendered,
              },
              evalSpecs,
            );

        await ResultModel.findOneAndUpdate(
          { runId: run._id, testCaseId: tc.id, model: m.model, attempt },
          {
            $set: {
              projectId: project._id,
              testCaseName: tc.name,
              input: tc.input,
              expectedOutput: tc.expectedOutput,
              provider: m.provider,
              output,
              usedMock,
              latencyMs,
              inputTokens,
              outputTokens,
              costUsd,
              scores: evalRes.scores,
              avgScore: evalRes.avgScore,
              passed: evalRes.passed,
              error: errorMsg,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );
      }
    });
    await Promise.all(pool);

    const summary = await computeRunSummary(run._id.toString(), models);
    const gateThreshold = body.minScore ?? project.defaultGateThreshold;
    const maxRegressionPct = body.maxRegressionPct ?? project.maxRegressionPct;

    // Optional baseline comparison for regression gate
    const baselineQuery: Record<string, unknown> = {
      projectId: project._id,
      promptId: prompt._id,
      datasetId: dataset._id,
      status: 'completed',
      _id: { $ne: run._id },
    };
    if (body.baselineVersion) {
      baselineQuery.promptVersion = body.baselineVersion;
    } else {
      baselineQuery.promptVersion = { $ne: versionDoc.version };
    }
    const baselineRun = await RunModel.findOne(baselineQuery).sort({ createdAt: -1 });

    let gateReasons: string[] = [];
    let comparisonPayload: CiRunResponseDTO['comparison'] = null;

    if (baselineRun) {
      const [baseResults, currResults] = await Promise.all([
        ResultModel.find({ runId: baselineRun._id }),
        ResultModel.find({ runId: run._id }),
      ]);
      const cmp = compareRunResults(
        baselineRun.toDTO(),
        baseResults.map((r) => r.toDTO()),
        run.toDTO(),
        currResults.map((r) => r.toDTO()),
        { defaultGateThreshold: gateThreshold, maxRegressionPct },
      );
      gateReasons = cmp.gateReasons;
      comparisonPayload = {
        baselineLabel: baselineRun.promptLabel,
        improvedCount: cmp.improvedCount,
        regressedCount: cmp.regressedCount,
        unchangedCount: cmp.unchangedCount,
        avgScoreA: cmp.avgScoreA,
        avgScoreB: cmp.avgScoreB,
        avgScoreDelta: cmp.avgScoreDelta,
        regressionPct: cmp.regressionPct,
        statisticalNote: cmp.statisticalNote,
      };
    } else if (summary.avgScore < gateThreshold) {
      gateReasons.push(
        `Avg score ${(summary.avgScore * 100).toFixed(1)}% is below CI gate minimum ${(gateThreshold * 100).toFixed(0)}%.`,
      );
    }

    const passed = gateReasons.length === 0;

    run.status = passed ? 'completed' : 'failed';
    run.completedCells = totalCells;
    run.summary = summary;
    run.completedAt = new Date();
    await run.save();

    const totalRuns = await RunModel.countDocuments({ projectId: project._id });
    await ProjectModel.updateOne(
      { _id: project._id },
      { $set: { 'stats.runCount': totalRuns, 'stats.lastScore': summary.avgScore } },
    );

    emitArenaEvent('system:event', {
      type: passed ? 'CI::GATE_PASSED' : 'CI::GATE_FAILED',
      message: `CI ${prompt.slug}@${versionDoc.label} -> ${(summary.avgScore * 100).toFixed(1)}% (${passed ? 'PASS' : 'FAIL'})`,
      timestamp: new Date().toISOString(),
    });

    const response: CiRunResponseDTO = {
      passed,
      status: passed ? 'passed' : 'failed',
      runId: run._id.toString(),
      projectSlug: project.slug,
      promptSlug: prompt.slug,
      promptLabel: versionDoc.label,
      datasetName: dataset.name,
      summary,
      gateThreshold,
      maxRegressionPct,
      gateReasons,
      comparison: comparisonPayload,
    };

    res.json(response);
  } catch (err) {
    next(err);
  }
});
