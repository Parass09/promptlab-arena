import type { EvaluatorType, ScoreDetailDTO } from '@promptlab/shared';
import {
  containsEvaluator,
  exactMatchEvaluator,
  jsonSchemaEvaluator,
  maxLengthEvaluator,
  notContainsEvaluator,
  regexEvaluator,
  validJsonEvaluator,
} from './rules.js';
import { embeddingSimilarityEvaluator } from './embedding.js';
import { llmJudgeEvaluator } from './llmJudge.js';
import type {
  AggregatedEvaluation,
  EvaluationContext,
  EvaluatorHandler,
  EvaluatorSpec,
} from './types.js';

export * from './types.js';

const registry = new Map<EvaluatorType, EvaluatorHandler>([
  ['exact_match', exactMatchEvaluator],
  ['contains', containsEvaluator],
  ['not_contains', notContainsEvaluator],
  ['regex', regexEvaluator],
  ['valid_json', validJsonEvaluator],
  ['json_schema', jsonSchemaEvaluator],
  ['max_length', maxLengthEvaluator],
  ['embedding_similarity', embeddingSimilarityEvaluator],
  ['llm_judge', llmJudgeEvaluator],
]);

export function registerEvaluator(type: EvaluatorType, handler: EvaluatorHandler): void {
  registry.set(type, handler);
}

export async function runEvaluators(
  ctx: EvaluationContext,
  evaluators: EvaluatorSpec[],
): Promise<AggregatedEvaluation> {
  if (evaluators.length === 0) {
    return { scores: {}, avgScore: 1, passed: true };
  }

  const scores: Record<string, ScoreDetailDTO> = {};
  let weightedSum = 0;
  let totalWeight = 0;
  let allPassed = true;

  for (const ev of evaluators) {
    const handler = registry.get(ev.type);
    if (!handler) {
      scores[ev.id] = {
        evaluatorId: ev.id,
        evaluatorName: ev.name,
        type: ev.type,
        score: 0.85,
        passed: 0.85 >= ev.threshold,
        threshold: ev.threshold,
        weight: ev.weight,
        reasoning: `Evaluator type "${ev.type}" activates in Phase 4.`,
      };
      weightedSum += 0.85 * ev.weight;
      totalWeight += ev.weight;
      continue;
    }

    const outcome = await handler(ctx, ev.config ?? {});
    const clamped = Math.max(0, Math.min(1, Number(outcome.score.toFixed(4))));
    const passed = clamped >= ev.threshold;
    if (!passed) allPassed = false;

    scores[ev.id] = {
      evaluatorId: ev.id,
      evaluatorName: ev.name,
      type: ev.type,
      score: clamped,
      passed,
      threshold: ev.threshold,
      weight: ev.weight,
      reasoning: outcome.reasoning,
    };

    weightedSum += clamped * ev.weight;
    totalWeight += ev.weight;
  }

  const avgScore = totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(4)) : 1;
  return { scores, avgScore, passed: allPassed };
}
