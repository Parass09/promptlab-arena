import Redis from 'ioredis';
import { Queue } from 'bullmq';
import {
  interpolateTemplate,
  type ModelRunSummaryDTO,
  type ProviderId,
  type RunModelSpec,
  type RunSummaryDTO,
} from '@promptlab/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { RunModel } from '../models/Run.js';
import { ResultModel } from '../models/Result.js';
import { ProjectModel } from '../models/Project.js';
import { callModel } from '../providers/index.js';
import { runEvaluators, type EvaluatorSpec } from '../evaluators/index.js';
import { emitArenaEvent } from './socketHub.js';

export interface CellTaskPayload {
  runId: string;
  projectId: string;
  systemPrompt: string;
  template: string;
  temperature: number;
  maxTokens: number;
  testCaseId: string;
  testCaseName: string;
  input: Record<string, string>;
  expectedOutput: string;
  provider: ProviderId;
  model: string;
  attempt: number;
  evaluators: EvaluatorSpec[];
}

const cancelledRuns = new Set<string>();
let bullQueue: Queue | null = null;
let redisChecked = false;
let redisAvailable = false;

async function ensureQueue(): Promise<Queue | null> {
  if (redisChecked) return redisAvailable ? bullQueue : null;
  redisChecked = true;

  const conn = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    connectTimeout: 800,
    retryStrategy: () => null,
  });

  try {
    await conn.connect();
    await conn.ping();
    bullQueue = new Queue('arena-runs', { connection: conn });
    redisAvailable = true;
    logger.info({ redis: env.REDIS_URL }, 'BullMQ queue "arena-runs" ready');
    return bullQueue;
  } catch {
    conn.disconnect();
    redisAvailable = false;
    logger.info('Redis unavailable locally — using in-process async worker pool for runs');
    return null;
  }
}

export async function isBullMQActive(): Promise<boolean> {
  const q = await ensureQueue();
  return q !== null;
}

export async function cancelRunExecution(runId: string): Promise<void> {
  cancelledRuns.add(runId);
  await RunModel.updateOne(
    { _id: runId, status: { $in: ['queued', 'running'] } },
    { $set: { status: 'cancelled', completedAt: new Date() } },
  );
  emitArenaEvent('run:cancelled', { runId });
  emitArenaEvent('system:event', {
    type: 'RUN::CANCELLED',
    message: `Run ${runId.slice(-6)} cancelled by operator`,
    timestamp: new Date().toISOString(),
  });
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] ?? 0);
}

export async function computeRunSummary(
  runId: string,
  models: RunModelSpec[],
): Promise<RunSummaryDTO> {
  const results = await ResultModel.find({ runId });
  if (results.length === 0) {
    return {
      avgScore: 0,
      passRate: 0,
      totalCostUsd: 0,
      avgLatencyMs: 0,
      p95LatencyMs: 0,
      perModel: [],
    };
  }

  const avgScore = Number(
    (results.reduce((s, r) => s + r.avgScore, 0) / results.length).toFixed(4),
  );
  const passRate = Number(
    (results.filter((r) => r.passed).length / results.length).toFixed(4),
  );
  const totalCostUsd = Number(results.reduce((s, r) => s + r.costUsd, 0).toFixed(6));
  const latencies = results.map((r) => r.latencyMs);
  const avgLatencyMs = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
  const p95LatencyMs = percentile(latencies, 95);

  const perModel: ModelRunSummaryDTO[] = models.map((m) => {
    const sub = results.filter((r) => r.model === m.model && r.provider === m.provider);
    if (sub.length === 0) {
      return {
        provider: m.provider,
        model: m.model,
        avgScore: 0,
        passRate: 0,
        avgLatencyMs: 0,
        totalCostUsd: 0,
        completedCells: 0,
      };
    }
    return {
      provider: m.provider,
      model: m.model,
      avgScore: Number((sub.reduce((s, r) => s + r.avgScore, 0) / sub.length).toFixed(4)),
      passRate: Number((sub.filter((r) => r.passed).length / sub.length).toFixed(4)),
      avgLatencyMs: Math.round(sub.reduce((s, r) => s + r.latencyMs, 0) / sub.length),
      totalCostUsd: Number(sub.reduce((s, r) => s + r.costUsd, 0).toFixed(6)),
      completedCells: sub.length,
    };
  });

  return { avgScore, passRate, totalCostUsd, avgLatencyMs, p95LatencyMs, perModel };
}

async function executeSingleCell(task: CellTaskPayload): Promise<void> {
  if (cancelledRuns.has(task.runId)) return;

  const sysInterp = interpolateTemplate(task.systemPrompt, task.input, { allowEmptyString: true });
  const userInterp = interpolateTemplate(task.template, task.input, { allowEmptyString: true });

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (sysInterp.rendered.trim()) {
    messages.push({ role: 'system', content: sysInterp.rendered });
  }
  messages.push({ role: 'user', content: userInterp.rendered });

  let output = '';
  let usedMock = true;
  let latencyMs = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;
  let errorMsg: string | null = null;

  try {
    const missing = Array.from(
      new Set([...sysInterp.missingVariables, ...userInterp.missingVariables]),
    );
    if (missing.length > 0) {
      throw new Error(`Missing variables in test case "${task.testCaseName}": ${missing.join(', ')}`);
    }

    const res = await callModel({
      provider: task.provider,
      model: task.model,
      messages,
      params: { temperature: task.temperature, maxTokens: task.maxTokens },
    });

    output = res.output;
    usedMock = res.usedMock;
    latencyMs = res.latencyMs;
    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;
    costUsd = res.costUsd;
  } catch (err) {
    errorMsg = (err as Error).message;
  }

  if (cancelledRuns.has(task.runId)) return;

  const evalRes = errorMsg
    ? { scores: {}, avgScore: 0, passed: false }
    : await runEvaluators(
        {
          output,
          expectedOutput: task.expectedOutput,
          input: task.input,
          renderedPrompt: userInterp.rendered,
        },
        task.evaluators,
      );

  // Idempotent upsert keyed by (runId, testCaseId, model, attempt)
  const doc = await ResultModel.findOneAndUpdate(
    {
      runId: task.runId,
      testCaseId: task.testCaseId,
      model: task.model,
      attempt: task.attempt,
    },
    {
      $set: {
        projectId: task.projectId,
        testCaseName: task.testCaseName,
        input: task.input,
        expectedOutput: task.expectedOutput,
        provider: task.provider,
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

  const completedCells = await ResultModel.countDocuments({ runId: task.runId });
  const runDoc = await RunModel.findByIdAndUpdate(
    task.runId,
    { $set: { completedCells } },
    { new: true },
  );

  emitArenaEvent('run:cell_completed', {
    runId: task.runId,
    projectId: task.projectId,
    completedCells,
    totalCells: runDoc?.totalCells ?? 0,
    result: doc.toDTO(),
  });

  emitArenaEvent('system:event', {
    type: evalRes.passed ? 'CELL::PASS' : 'CELL::FAIL',
    message: `${task.testCaseName} × ${task.model} → score ${(evalRes.avgScore * 100).toFixed(0)}% (${latencyMs}ms)`,
    timestamp: new Date().toISOString(),
  });
}

export async function dispatchRunPipeline(
  runId: string,
  projectId: string,
  models: RunModelSpec[],
  tasks: CellTaskPayload[],
): Promise<'bullmq' | 'local'> {
  cancelledRuns.delete(runId);

  const queue = await ensureQueue();
  const mode: 'bullmq' | 'local' = queue ? 'bullmq' : 'local';

  await RunModel.updateOne(
    { _id: runId },
    { $set: { status: 'running', executionMode: mode, startedAt: new Date() } },
  );

  emitArenaEvent('run:started', {
    runId,
    projectId,
    totalCells: tasks.length,
    executionMode: mode,
  });

  emitArenaEvent('system:event', {
    type: mode === 'bullmq' ? 'BULLMQ::ENQUEUED' : 'WORKER::STARTED',
    message: `Run ${runId.slice(-6)} started (${tasks.length} cells across ${models.length} model(s))`,
    timestamp: new Date().toISOString(),
  });

  // Always schedule non-blocking execution (in BullMQ mode, jobs are queued; in local dev mode, executed in concurrent pool)
  if (queue) {
    await queue.addBulk(
      tasks.map((t) => ({
        name: 'eval-cell',
        data: t,
        opts: {
          jobId: `${t.runId}-${t.testCaseId}-${t.model}-${t.attempt}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 400 },
        },
      })),
    );
  }

  // Execute cells asynchronously with bounded concurrency so UI gets real-time Socket.io streaming
  // even when standalone worker isn't attached to embedded in-memory MongoDB.
  setImmediate(async () => {
    try {
      const concurrency = 4;
      let cursor = 0;

      const workers = Array.from({ length: Math.min(concurrency, Math.max(1, tasks.length)) }, async () => {
        while (cursor < tasks.length) {
          if (cancelledRuns.has(runId)) return;
          const idx = cursor++;
          const task = tasks[idx];
          if (task) {
            await executeSingleCell(task);
          }
        }
      });

      await Promise.all(workers);

      if (cancelledRuns.has(runId)) {
        const partialSummary = await computeRunSummary(runId, models);
        await RunModel.updateOne(
          { _id: runId },
          { $set: { status: 'cancelled', summary: partialSummary, completedAt: new Date() } },
        );
        return;
      }

      const summary = await computeRunSummary(runId, models);
      const completedCount = await ResultModel.countDocuments({ runId });
      await RunModel.updateOne(
        { _id: runId },
        {
          $set: {
            status: 'completed',
            completedCells: completedCount,
            summary,
            completedAt: new Date(),
          },
        },
      );

      const totalRuns = await RunModel.countDocuments({ projectId });
      await ProjectModel.updateOne(
        { _id: projectId },
        { $set: { 'stats.runCount': totalRuns, 'stats.lastScore': summary.avgScore } },
      );

      emitArenaEvent('run:completed', {
        runId,
        projectId,
        status: 'completed',
        summary,
      });

      emitArenaEvent('system:event', {
        type: 'RUN::COMPLETED',
        message: `Run ${runId.slice(-6)} finished · avg ${(summary.avgScore * 100).toFixed(1)}% · pass ${(summary.passRate * 100).toFixed(0)}% · $${summary.totalCostUsd.toFixed(4)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      logger.error({ err, runId }, 'Run pipeline failed');
      await RunModel.updateOne(
        { _id: runId },
        { $set: { status: 'failed', completedAt: new Date() } },
      );
      emitArenaEvent('run:completed', { runId, projectId, status: 'failed' });
    }
  });

  return mode;
}
