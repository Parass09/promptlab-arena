import { Router } from 'express';
import mongoose from 'mongoose';
import {
  createRunSchema,
  humanFeedbackSchema,
  type CreateRunInput,
  type GroupedResultDTO,
  type HeatmapCellDTO,
  type HeatmapColumnDTO,
  type HeatmapMatrixDTO,
  type HumanFeedbackInput,
  type ResultDTO,
} from '@promptlab/shared';
import { ProjectModel } from '../models/Project.js';
import { PromptModel } from '../models/Prompt.js';
import { DatasetModel } from '../models/Dataset.js';
import { EvaluatorConfigModel } from '../models/EvaluatorConfig.js';
import { RunModel } from '../models/Run.js';
import { ResultModel } from '../models/Result.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  cancelRunExecution,
  dispatchRunPipeline,
  type CellTaskPayload,
} from '../services/runEngine.js';
import { compareRunResults } from '../services/regression.js';

export const runsRouter = Router({ mergeParams: true });

runsRouter.use(requireAuth);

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

runsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const runs = await RunModel.find({ projectId: project._id })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({ runs: runs.map((r) => r.toDTO()) });
  } catch (err) {
    next(err);
  }
});

runsRouter.post(
  '/',
  validateBody(createRunSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProject(req);
      const body = req.body as CreateRunInput;

      if (!mongoose.isValidObjectId(body.promptId) || !mongoose.isValidObjectId(body.datasetId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid promptId or datasetId');
      }

      const [prompt, dataset] = await Promise.all([
        PromptModel.findOne({ _id: body.promptId, projectId: project._id }),
        DatasetModel.findOne({ _id: body.datasetId, projectId: project._id }),
      ]);

      if (!prompt) throw new AppError(404, 'PROMPT_NOT_FOUND', 'Prompt not found');
      if (!dataset) throw new AppError(404, 'DATASET_NOT_FOUND', 'Dataset not found');

      const versionDoc = prompt.versions.find((v) => v.version === body.promptVersion);
      if (!versionDoc) {
        throw new AppError(
          404,
          'VERSION_NOT_FOUND',
          `Prompt version v${body.promptVersion} not found`,
        );
      }

      const datasetDTO = dataset.toDTO();
      if (datasetDTO.testCases.length === 0) {
        throw new AppError(400, 'EMPTY_DATASET', 'Selected dataset has 0 test cases');
      }

      const evaluatorFilter: Record<string, unknown> = { projectId: project._id, enabled: true };
      if (body.evaluatorIds && body.evaluatorIds.length > 0) {
        const validIds = body.evaluatorIds.filter((id) => mongoose.isValidObjectId(id));
        evaluatorFilter._id = { $in: validIds };
      }
      const evaluatorDocs = await EvaluatorConfigModel.find(evaluatorFilter);
      const evaluatorSpecs = evaluatorDocs.map((e) => {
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
      const totalCells = datasetDTO.testCases.length * body.models.length * repeatCount;

      const run = await RunModel.create({
        projectId: project._id,
        promptId: prompt._id,
        promptName: prompt.name,
        promptSlug: prompt.slug,
        promptVersion: versionDoc.version,
        promptLabel: versionDoc.label,
        datasetId: dataset._id,
        datasetName: dataset.name,
        models: body.models,
        evaluatorIds: evaluatorDocs.map((e) => e._id),
        repeatCount,
        status: 'queued',
        totalCells,
        completedCells: 0,
      });

      const tasks: CellTaskPayload[] = [];
      for (const tc of datasetDTO.testCases) {
        for (const modelSpec of body.models) {
          for (let attempt = 1; attempt <= repeatCount; attempt++) {
            tasks.push({
              runId: run._id.toString(),
              projectId: project._id.toString(),
              systemPrompt: versionDoc.systemPrompt,
              template: versionDoc.template,
              temperature: versionDoc.modelConfig.temperature,
              maxTokens: versionDoc.modelConfig.maxTokens,
              testCaseId: tc.id,
              testCaseName: tc.name,
              input: tc.input,
              expectedOutput: tc.expectedOutput,
              provider: modelSpec.provider,
              model: modelSpec.model,
              attempt,
              evaluators: evaluatorSpecs,
            });
          }
        }
      }

      const mode = await dispatchRunPipeline(
        run._id.toString(),
        project._id.toString(),
        body.models,
        tasks,
      );
      run.executionMode = mode;
      run.status = 'running';

      res.status(201).json({ run: run.toDTO() });
    } catch (err) {
      next(err);
    }
  },
);

// Compare Run A (baseline) vs Run B (candidate)
runsRouter.get('/compare', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const runAId = String(req.query.runA ?? '');
    const runBId = String(req.query.runB ?? '');

    if (!mongoose.isValidObjectId(runAId) || !mongoose.isValidObjectId(runBId)) {
      throw new AppError(400, 'INVALID_ID', 'Query parameters runA and runB must be valid IDs');
    }

    const [runA, runB] = await Promise.all([
      RunModel.findOne({ _id: runAId, projectId: project._id }),
      RunModel.findOne({ _id: runBId, projectId: project._id }),
    ]);

    if (!runA || !runB) {
      throw new AppError(404, 'RUN_NOT_FOUND', 'One or both runs were not found');
    }

    const [resultsA, resultsB] = await Promise.all([
      ResultModel.find({ runId: runA._id }),
      ResultModel.find({ runId: runB._id }),
    ]);

    const comparison = compareRunResults(
      runA.toDTO(),
      resultsA.map((r) => r.toDTO()),
      runB.toDTO(),
      resultsB.map((r) => r.toDTO()),
      {
        defaultGateThreshold: project.defaultGateThreshold,
        maxRegressionPct: project.maxRegressionPct,
      },
    );

    res.json({ comparison });
  } catch (err) {
    next(err);
  }
});

// Matrix for Test-Case Heatmap (test cases x model-versions)
runsRouter.get('/matrix', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const runs = await RunModel.find({ projectId: project._id, status: 'completed' })
      .sort({ createdAt: -1 })
      .limit(4);

    // Order chronologically so columns show v1 -> v2 -> v3 left-to-right
    const orderedRuns = [...runs].reverse();
    const runIds = orderedRuns.map((r) => r._id);
    const results = await ResultModel.find({ runId: { $in: runIds } }).sort({ createdAt: 1 });

    const columns: HeatmapColumnDTO[] = [];
    const colKeySeen = new Set<string>();
    const rowMap = new Map<string, string>();
    const cells: Record<string, HeatmapCellDTO> = {};

    // Track previous version output per (testCaseId, model) for click-to-diff drawer
    const prevByCaseModel = new Map<string, { output: string; score: number; label: string }>();

    for (const run of orderedRuns) {
      const runId = run._id.toString();
      for (const m of run.models) {
        const colKey = `${runId}::${m.model}`;
        if (!colKeySeen.has(colKey)) {
          colKeySeen.add(colKey);
          columns.push({
            colKey,
            runId,
            promptLabel: run.promptLabel,
            promptVersion: run.promptVersion,
            model: m.model,
            provider: m.provider,
          });
        }
      }

      const runResults = results.filter((r) => r.runId.toString() === runId);
      // Collapse repeat attempts by taking average score & first output
      const grouped = new Map<string, ResultDTO[]>();
      for (const doc of runResults) {
        const dto = doc.toDTO();
        rowMap.set(dto.testCaseId, dto.testCaseName);
        const k = `${dto.testCaseId}::${dto.model}`;
        const list = grouped.get(k) ?? [];
        list.push(dto);
        grouped.set(k, list);
      }

      for (const [cmKey, items] of grouped.entries()) {
        const first = items[0]!;
        const avgScore = Number(
          (items.reduce((s, x) => s + x.avgScore, 0) / items.length).toFixed(4),
        );
        const colKey = `${runId}::${first.model}`;
        const cellKey = `${first.testCaseId}::${colKey}`;
        const prev = prevByCaseModel.get(cmKey);

        const judgeScore = Object.values(first.scores).find((s) => s.type === 'llm_judge');
        const firstFailing = Object.values(first.scores).find((s) => !s.passed);
        const reasoning =
          firstFailing?.reasoning ??
          judgeScore?.reasoning ??
          Object.values(first.scores)[0]?.reasoning ??
          'Passed all active evaluators.';

        cells[cellKey] = {
          resultId: first.id,
          testCaseId: first.testCaseId,
          testCaseName: first.testCaseName,
          colKey,
          runId,
          promptVersion: run.promptVersion,
          promptLabel: run.promptLabel,
          model: first.model,
          score: avgScore,
          passed: items.every((i) => i.passed),
          latencyMs: Math.round(items.reduce((s, x) => s + x.latencyMs, 0) / items.length),
          costUsd: Number((items.reduce((s, x) => s + x.costUsd, 0) / items.length).toFixed(6)),
          output: first.output,
          reasoning,
          scores: first.scores,
          prevOutput: prev?.output ?? null,
          prevScore: prev?.score ?? null,
          prevLabel: prev?.label ?? null,
        };

        prevByCaseModel.set(cmKey, {
          output: first.output,
          score: avgScore,
          label: run.promptLabel,
        });
      }
    }

    const matrix: HeatmapMatrixDTO = {
      columns,
      rows: Array.from(rowMap.entries()).map(([testCaseId, testCaseName]) => ({
        testCaseId,
        testCaseName,
      })),
      cells,
    };

    res.json({ matrix });
  } catch (err) {
    next(err);
  }
});

runsRouter.get('/:runId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const runId = String(req.params.runId);
    if (!mongoose.isValidObjectId(runId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid run identifier');
    }
    const run = await RunModel.findOne({ _id: runId, projectId: project._id });
    if (!run) throw new AppError(404, 'RUN_NOT_FOUND', 'Run not found');
    res.json({ run: run.toDTO() });
  } catch (err) {
    next(err);
  }
});

runsRouter.post('/:runId/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const runId = String(req.params.runId);
    if (!mongoose.isValidObjectId(runId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid run identifier');
    }
    const run = await RunModel.findOne({ _id: runId, projectId: project._id });
    if (!run) throw new AppError(404, 'RUN_NOT_FOUND', 'Run not found');

    await cancelRunExecution(runId);
    const refreshed = await RunModel.findById(runId);
    res.json({ run: refreshed!.toDTO() });
  } catch (err) {
    next(err);
  }
});

runsRouter.get('/:runId/results', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await assertProject(req);
    const runId = String(req.params.runId);
    if (!mongoose.isValidObjectId(runId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid run identifier');
    }

    const run = await RunModel.findOne({ _id: runId, projectId: project._id });
    if (!run) throw new AppError(404, 'RUN_NOT_FOUND', 'Run not found');

    const filter: Record<string, unknown> = { runId: run._id };
    if (typeof req.query.model === 'string' && req.query.model.trim()) {
      filter.model = req.query.model.trim();
    }
    if (typeof req.query.passed === 'string') {
      if (req.query.passed === 'true') filter.passed = true;
      if (req.query.passed === 'false') filter.passed = false;
    }
    if (typeof req.query.testCaseId === 'string' && req.query.testCaseId.trim()) {
      filter.testCaseId = req.query.testCaseId.trim();
    }

    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 100)));
    const skip = (page - 1) * limit;

    const [results, total] = await Promise.all([
      ResultModel.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit),
      ResultModel.countDocuments(filter),
    ]);

    const dtos: ResultDTO[] = results.map((r) => r.toDTO());

    // Optional repeat-run grouping across attempts per (testCaseId, model)
    let grouped: GroupedResultDTO[] | undefined;
    if (req.query.grouped === 'true') {
      const map = new Map<string, ResultDTO[]>();
      for (const item of dtos) {
        const key = `${item.testCaseId}::${item.provider}::${item.model}`;
        const list = map.get(key) ?? [];
        list.push(item);
        map.set(key, list);
      }

      grouped = Array.from(map.entries()).map(([key, items]) => {
        const scores = items.map((i) => i.avgScore);
        const meanScore = scores.reduce((a, b) => a + b, 0) / scores.length;
        const variance =
          scores.reduce((acc, s) => acc + Math.pow(s - meanScore, 2), 0) / scores.length;
        const stdDevScore = Number(Math.sqrt(variance).toFixed(4));
        const first = items[0]!;
        return {
          key,
          testCaseId: first.testCaseId,
          testCaseName: first.testCaseName,
          provider: first.provider,
          model: first.model,
          attempts: items.length,
          meanScore: Number(meanScore.toFixed(4)),
          minScore: Number(Math.min(...scores).toFixed(4)),
          maxScore: Number(Math.max(...scores).toFixed(4)),
          stdDevScore,
          passRate: Number((items.filter((i) => i.passed).length / items.length).toFixed(4)),
          meanLatencyMs: Math.round(items.reduce((a, i) => a + i.latencyMs, 0) / items.length),
          totalCostUsd: Number(items.reduce((a, i) => a + i.costUsd, 0).toFixed(6)),
          items: items.sort((a, b) => a.attempt - b.attempt),
        };
      });
    }

    res.json({
      results: dtos,
      ...(grouped ? { grouped } : {}),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

// Human feedback (thumbs up / down) on any output -> updates judge-vs-human agreement %
runsRouter.patch(
  '/:runId/results/:resultId/feedback',
  validateBody(humanFeedbackSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await assertProject(req);
      const runId = String(req.params.runId);
      const resultId = String(req.params.resultId);
      if (!mongoose.isValidObjectId(runId) || !mongoose.isValidObjectId(resultId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid run or result identifier');
      }

      const body = req.body as HumanFeedbackInput;
      const updated = await ResultModel.findOneAndUpdate(
        { _id: resultId, runId, projectId: project._id },
        { $set: { humanFeedback: body.feedback } },
        { new: true },
      );

      if (!updated) {
        throw new AppError(404, 'RESULT_NOT_FOUND', 'Result not found');
      }

      const voted = await ResultModel.find({
        projectId: project._id,
        humanFeedback: { $in: ['up', 'down'] },
      });
      let aligned = 0;
      for (const r of voted) {
        const judgeLiked = r.avgScore >= 0.75;
        const humanLiked = r.humanFeedback === 'up';
        if (judgeLiked === humanLiked) aligned += 1;
      }

      res.json({
        result: updated.toDTO(),
        humanAgreement: {
          totalVotes: voted.length,
          alignedVotes: aligned,
          agreementPct: voted.length > 0 ? Number(((aligned / voted.length) * 100).toFixed(1)) : null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
