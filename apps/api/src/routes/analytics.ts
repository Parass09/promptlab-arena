import { Router } from 'express';
import mongoose from 'mongoose';
import type { GalaxyOrbDTO, ProjectAnalyticsDTO, ProviderId } from '@promptlab/shared';
import { ProjectModel } from '../models/Project.js';
import { RunModel } from '../models/Run.js';
import { ResultModel } from '../models/Result.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { markParetoFrontier } from '../services/regression.js';

export const analyticsRouter = Router({ mergeParams: true });

analyticsRouter.use(requireAuth);

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] ?? 0);
}

analyticsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const projectId = String(req.params.projectId);
    if (!mongoose.isValidObjectId(projectId)) {
      throw new AppError(400, 'INVALID_PROJECT_ID', 'Invalid project identifier');
    }
    const project = await ProjectModel.findOne({ _id: projectId, ownerId: req.user!._id });
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    const runs = await RunModel.find({ projectId: project._id, status: 'completed' })
      .sort({ createdAt: 1 })
      .limit(30);

    const scoreTrend = runs.map((r) => ({
      runId: r._id.toString(),
      promptLabel: r.promptLabel,
      promptVersion: r.promptVersion,
      promptSlug: r.promptSlug,
      avgScore: r.summary?.avgScore ?? 0,
      passRate: r.summary?.passRate ?? 0,
      totalCostUsd: r.summary?.totalCostUsd ?? 0,
      avgLatencyMs: r.summary?.avgLatencyMs ?? 0,
      createdAt: r.createdAt.toISOString(),
    }));

    const runLabelMap = new Map<string, string>();
    for (const r of runs) {
      runLabelMap.set(r._id.toString(), r.promptLabel);
    }

    const results = await ResultModel.find({ projectId: project._id }).limit(2000);

    // Group orbs by (model + promptLabel)
    const orbGroups = new Map<
      string,
      {
        provider: ProviderId;
        model: string;
        promptLabel: string;
        scores: number[];
        costs: number[];
        latencies: number[];
      }
    >();

    const latencyByModel = new Map<string, number[]>();
    let totalVotes = 0;
    let alignedVotes = 0;

    for (const r of results) {
      const promptLabel = runLabelMap.get(r.runId.toString()) ?? 'v1';
      const orbKey = `${r.model}::${promptLabel}`;
      const bucket = orbGroups.get(orbKey) ?? {
        provider: r.provider,
        model: r.model,
        promptLabel,
        scores: [],
        costs: [],
        latencies: [],
      };
      bucket.scores.push(r.avgScore);
      bucket.costs.push(r.costUsd);
      bucket.latencies.push(r.latencyMs);
      orbGroups.set(orbKey, bucket);

      const latList = latencyByModel.get(r.model) ?? [];
      latList.push(r.latencyMs);
      latencyByModel.set(r.model, latList);

      if (r.humanFeedback === 'up' || r.humanFeedback === 'down') {
        totalVotes += 1;
        const judgePassed = r.avgScore >= 0.75;
        const humanLiked = r.humanFeedback === 'up';
        if (judgePassed === humanLiked) alignedVotes += 1;
      }
    }

    const rawOrbs: GalaxyOrbDTO[] = Array.from(orbGroups.entries()).map(([id, g]) => {
      const avgScore = Number((g.scores.reduce((a, b) => a + b, 0) / g.scores.length).toFixed(4));
      const avgCostPerCall = g.costs.reduce((a, b) => a + b, 0) / g.costs.length;
      const costPer1kUsd = Number((avgCostPerCall * 1000).toFixed(3));
      const avgLatencyMs = Math.round(
        g.latencies.reduce((a, b) => a + b, 0) / g.latencies.length,
      );
      return {
        id,
        label: `${g.model} · ${g.promptLabel}`,
        provider: g.provider,
        model: g.model,
        promptLabel: g.promptLabel,
        avgScore,
        costPer1kUsd,
        avgLatencyMs,
        volume: g.scores.length,
        onFrontier: false,
      };
    });

    const { orbs, frontier } = markParetoFrontier(rawOrbs);

    const latencyPercentiles = Array.from(latencyByModel.entries()).map(([model, vals]) => ({
      model,
      p50: percentile(vals, 50),
      p95: percentile(vals, 95),
      p99: percentile(vals, 99),
    }));

    const analytics: ProjectAnalyticsDTO = {
      scoreTrend,
      galaxy: orbs,
      frontier,
      latencyPercentiles,
      humanAgreement: {
        totalVotes,
        alignedVotes,
        agreementPct:
          totalVotes > 0 ? Number(((alignedVotes / totalVotes) * 100).toFixed(1)) : null,
      },
    };

    res.json({ analytics });
  } catch (err) {
    next(err);
  }
});
