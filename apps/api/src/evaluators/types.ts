import type { EvaluatorType, ScoreDetailDTO } from '@promptlab/shared';

export interface EvaluationContext {
  output: string;
  expectedOutput: string;
  input: Record<string, string>;
  renderedPrompt: string;
}

export interface EvaluatorSpec {
  id: string;
  name: string;
  type: EvaluatorType;
  threshold: number;
  weight: number;
  config: Record<string, unknown>;
}

export interface SingleEvalOutcome {
  score: number; // 0..1
  reasoning: string;
}

export type EvaluatorHandler = (
  ctx: EvaluationContext,
  config: Record<string, unknown>,
) => Promise<SingleEvalOutcome> | SingleEvalOutcome;

export interface AggregatedEvaluation {
  scores: Record<string, ScoreDetailDTO>;
  avgScore: number;
  passed: boolean;
}
