import { z } from 'zod';
export * from './interpolation.js';

// ================= AUTH SCHEMAS =================
export const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email required').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password too long'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  createdAt: string;
}

// ================= PROJECT SCHEMAS =================
export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(80),
  description: z.string().trim().max(400).optional().default(''),
  environment: z.enum(['production', 'staging', 'sandbox']).optional().default('production'),
  defaultGateThreshold: z.number().min(0).max(1).optional().default(0.8),
  maxRegressionPct: z.number().min(0).max(100).optional().default(10),
});

export const updateProjectSchema = createProjectSchema.partial();

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export interface ProjectDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  environment: 'production' | 'staging' | 'sandbox';
  defaultGateThreshold: number;
  maxRegressionPct: number;
  ownerId: string;
  stats: {
    promptCount: number;
    datasetCount: number;
    runCount: number;
    lastScore: number | null;
  };
  createdAt: string;
  updatedAt: string;
}

// ================= MODEL PRICING TABLE =================
export const providerIdSchema = z.enum(['openai', 'anthropic', 'gemini', 'mock']);
export type ProviderId = z.infer<typeof providerIdSchema>;

export interface ModelPricingEntry {
  provider: ProviderId;
  model: string;
  displayName: string;
  inputPer1MUsd: number;
  outputPer1MUsd: number;
  contextWindow: number;
  accentColor: string;
}

export const MODEL_PRICING: ModelPricingEntry[] = [
  {
    provider: 'openai',
    model: 'gpt-4o',
    displayName: 'GPT-4o',
    inputPer1MUsd: 2.5,
    outputPer1MUsd: 10.0,
    contextWindow: 128000,
    accentColor: '#19F0FF',
  },
  {
    provider: 'openai',
    model: 'gpt-4o-mini',
    displayName: 'GPT-4o Mini',
    inputPer1MUsd: 0.15,
    outputPer1MUsd: 0.6,
    contextWindow: 128000,
    accentColor: '#19F0FF',
  },
  {
    provider: 'anthropic',
    model: 'claude-3-5-sonnet',
    displayName: 'Claude 3.5 Sonnet',
    inputPer1MUsd: 3.0,
    outputPer1MUsd: 15.0,
    contextWindow: 200000,
    accentColor: '#C6FF3D',
  },
  {
    provider: 'anthropic',
    model: 'claude-3-5-haiku',
    displayName: 'Claude 3.5 Haiku',
    inputPer1MUsd: 0.8,
    outputPer1MUsd: 4.0,
    contextWindow: 200000,
    accentColor: '#C6FF3D',
  },
  {
    provider: 'gemini',
    model: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    inputPer1MUsd: 1.25,
    outputPer1MUsd: 10.0,
    contextWindow: 1000000,
    accentColor: '#FFB020',
  },
  {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    inputPer1MUsd: 0.15,
    outputPer1MUsd: 0.6,
    contextWindow: 1000000,
    accentColor: '#FFB020',
  },
  {
    provider: 'mock',
    model: 'mock-arena-pro',
    displayName: 'Mock Arena Pro',
    inputPer1MUsd: 0.5,
    outputPer1MUsd: 1.5,
    contextWindow: 128000,
    accentColor: '#FF2E88',
  },
];

export function calculateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = MODEL_PRICING.find((m) => m.model === model) ?? {
    inputPer1MUsd: 1.0,
    outputPer1MUsd: 3.0,
  };
  const cost =
    (inputTokens / 1_000_000) * pricing.inputPer1MUsd +
    (outputTokens / 1_000_000) * pricing.outputPer1MUsd;
  return Number(cost.toFixed(6));
}

// ================= PROMPT & VERSION SCHEMAS =================
export const modelConfigSchema = z.object({
  provider: providerIdSchema.default('openai'),
  model: z.string().trim().min(1).default('gpt-4o'),
  temperature: z.number().min(0).max(2).default(0.2),
  maxTokens: z.number().int().min(16).max(16384).default(512),
});

export const createPromptSchema = z.object({
  name: z.string().trim().min(2, 'Prompt name must be at least 2 characters').max(90),
  description: z.string().trim().max(400).optional().default(''),
  systemPrompt: z.string().max(8000).optional().default('You are a helpful, accurate assistant.'),
  template: z.string().min(1, 'Prompt template is required').max(16000),
  modelConfig: modelConfigSchema.optional(),
  commitMessage: z.string().trim().min(2).max(200).optional().default('Initial prompt version'),
});

export const createPromptVersionSchema = z.object({
  systemPrompt: z.string().max(8000).optional().default(''),
  template: z.string().min(1, 'Prompt template is required').max(16000),
  modelConfig: modelConfigSchema.optional(),
  commitMessage: z.string().trim().min(2, 'Commit message required').max(200),
});

export const playgroundRunSchema = z.object({
  version: z.number().int().min(1).optional(),
  systemPrompt: z.string().max(8000).optional(),
  template: z.string().min(1).max(16000).optional(),
  variables: z.record(z.string()).default({}),
  provider: providerIdSchema.default('openai'),
  model: z.string().trim().min(1).default('gpt-4o'),
  temperature: z.number().min(0).max(2).optional().default(0.2),
  maxTokens: z.number().int().min(16).max(4096).optional().default(512),
});

export type ModelConfigDTO = z.infer<typeof modelConfigSchema>;
export type CreatePromptInput = z.infer<typeof createPromptSchema>;
export type CreatePromptVersionInput = z.infer<typeof createPromptVersionSchema>;
export type PlaygroundRunInput = z.infer<typeof playgroundRunSchema>;

export interface PromptVersionDTO {
  version: number;
  label: string;
  systemPrompt: string;
  template: string;
  detectedVariables: string[];
  modelConfig: ModelConfigDTO;
  commitMessage: string;
  authorName: string;
  createdAt: string;
}

export interface PromptDTO {
  id: string;
  projectId: string;
  slug: string;
  name: string;
  description: string;
  latestVersion: number;
  versions: PromptVersionDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface PlaygroundResultDTO {
  renderedSystemPrompt: string;
  renderedUserPrompt: string;
  provider: ProviderId;
  model: string;
  usedMock: boolean;
  output: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface ProviderStatusDTO {
  provider: ProviderId;
  configured: boolean;
  mode: 'live' | 'mock';
  models: ModelPricingEntry[];
}

// ================= DATASET & TEST CASE SCHEMAS =================
export const testCaseInputSchema = z.object({
  name: z.string().trim().min(1, 'Case name required').max(100),
  input: z.record(z.string()).refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one input variable is required',
  }),
  expectedOutput: z.string().max(8000).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
});

export const updateTestCaseSchema = testCaseInputSchema.partial();

export const createDatasetSchema = z.object({
  name: z.string().trim().min(2, 'Dataset name must be at least 2 characters').max(90),
  description: z.string().trim().max(400).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
  testCases: z.array(testCaseInputSchema).max(500).optional().default([]),
});

export const updateDatasetSchema = z.object({
  name: z.string().trim().min(2).max(90).optional(),
  description: z.string().trim().max(400).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
});

export const importDatasetCasesSchema = z.object({
  format: z.enum(['json', 'csv']),
  payload: z.string().min(1, 'Import content is required'),
});

export const generateCasesSchema = z.object({
  count: z.number().int().min(1).max(15).default(5),
  strategy: z.enum(['edge_cases', 'adversarial', 'mixed']).default('mixed'),
  provider: providerIdSchema.optional(),
  model: z.string().optional(),
});

export type TestCaseInput = z.infer<typeof testCaseInputSchema>;
export type UpdateTestCaseInput = z.infer<typeof updateTestCaseSchema>;
export type CreateDatasetInput = z.infer<typeof createDatasetSchema>;
export type UpdateDatasetInput = z.infer<typeof updateDatasetSchema>;
export type ImportDatasetCasesInput = z.infer<typeof importDatasetCasesSchema>;
export type GenerateCasesInput = z.infer<typeof generateCasesSchema>;

export interface TestCaseDTO {
  id: string;
  name: string;
  input: Record<string, string>;
  expectedOutput: string;
  tags: string[];
  createdAt: string;
}

export interface DatasetDTO {
  id: string;
  projectId: string;
  name: string;
  description: string;
  tags: string[];
  testCaseCount: number;
  testCases: TestCaseDTO[];
  createdAt: string;
  updatedAt: string;
}

// ================= EVALUATOR SCHEMAS =================
export const evaluatorTypeSchema = z.enum([
  'exact_match',
  'contains',
  'not_contains',
  'regex',
  'valid_json',
  'json_schema',
  'max_length',
  'embedding_similarity',
  'llm_judge',
]);

export type EvaluatorType = z.infer<typeof evaluatorTypeSchema>;

export const createEvaluatorSchema = z.object({
  name: z.string().trim().min(2, 'Evaluator name required').max(80),
  type: evaluatorTypeSchema,
  description: z.string().trim().max(300).optional().default(''),
  threshold: z.number().min(0).max(1).optional().default(0.75),
  weight: z.number().min(0.1).max(10).optional().default(1),
  enabled: z.boolean().optional().default(true),
  config: z.record(z.unknown()).optional().default({}),
});

export const updateEvaluatorSchema = createEvaluatorSchema.partial();

export type CreateEvaluatorInput = z.infer<typeof createEvaluatorSchema>;
export type UpdateEvaluatorInput = z.infer<typeof updateEvaluatorSchema>;

export interface EvaluatorConfigDTO {
  id: string;
  projectId: string;
  name: string;
  type: EvaluatorType;
  description: string;
  threshold: number;
  weight: number;
  enabled: boolean;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// ================= RUBRIC, JUDGE LAB & EMBEDDING SCHEMAS =================
export const rubricCriterionSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, 'Criterion name required').max(60),
  description: z.string().trim().max(300).default(''),
  weight: z.number().min(1).max(100).default(25),
});

export type RubricCriterionDTO = z.infer<typeof rubricCriterionSchema>;

export const testJudgeSchema = z.object({
  mode: z.enum(['single', 'pairwise']).default('single'),
  promptContext: z.string().max(6000).optional().default(''),
  outputA: z.string().min(1, 'Candidate output is required').max(8000),
  outputB: z.string().max(8000).optional().default(''),
  expectedOutput: z.string().max(8000).optional().default(''),
  criteria: z.array(rubricCriterionSchema).min(1, 'At least one rubric criterion is required').max(10),
  judgeProvider: providerIdSchema.default('anthropic'),
  judgeModel: z.string().trim().min(1).default('claude-3-5-sonnet'),
  judgeSamples: z.number().int().min(1).max(3).default(1),
  pairwiseSwap: z.boolean().default(true),
  requireReasoningFirst: z.boolean().default(true),
});

export const testEmbeddingSchema = z.object({
  output: z.string().min(1, 'Candidate output required').max(8000),
  expectedOutput: z.string().min(1, 'Expected output required').max(8000),
  threshold: z.number().min(0).max(1).default(0.75),
});

export type TestJudgeInput = z.infer<typeof testJudgeSchema>;
export type TestEmbeddingInput = z.infer<typeof testEmbeddingSchema>;

export interface JudgeTestResultDTO {
  mode: 'single' | 'pairwise';
  score: number;
  scoreB?: number;
  winner?: 'A' | 'B' | 'tie';
  swapConsistent?: boolean;
  reasoning: string;
  criteriaScores: Record<string, number>;
  samplesRun: number;
  usedMock: boolean;
  judgeModel: string;
  latencyMs: number;
  costUsd: number;
}

export interface EmbeddingTestResultDTO {
  similarity: number;
  passed: boolean;
  threshold: number;
  usedMock: boolean;
  reasoning: string;
}

export interface GroupedResultDTO {
  key: string;
  testCaseId: string;
  testCaseName: string;
  provider: ProviderId;
  model: string;
  attempts: number;
  meanScore: number;
  minScore: number;
  maxScore: number;
  stdDevScore: number;
  passRate: number;
  meanLatencyMs: number;
  totalCostUsd: number;
  items: ResultDTO[];
}

// ================= REGRESSION COMPARE, HEATMAP & ANALYTICS =================
export interface CompareCellDiffDTO {
  key: string;
  testCaseId: string;
  testCaseName: string;
  model: string;
  provider: ProviderId;
  scoreA: number;
  scoreB: number;
  delta: number;
  status: 'improved' | 'regressed' | 'unchanged';
  outputA: string;
  outputB: string;
  latencyA: number;
  latencyB: number;
  costA: number;
  costB: number;
}

export interface RadarCriterionPointDTO {
  criterion: string;
  scoreA: number;
  scoreB: number;
}

export interface RunComparisonDTO {
  runA: RunDTO;
  runB: RunDTO;
  improvedCount: number;
  regressedCount: number;
  unchangedCount: number;
  totalPairs: number;
  avgScoreA: number;
  avgScoreB: number;
  avgScoreDelta: number;
  costDeltaUsd: number;
  latencyDeltaMs: number;
  regressionPct: number;
  gateThreshold: number;
  maxRegressionPct: number;
  gatePassed: boolean;
  gateReasons: string[];
  statisticalNote: string | null;
  radar: RadarCriterionPointDTO[];
  cells: CompareCellDiffDTO[];
}

export interface HeatmapColumnDTO {
  colKey: string;
  runId: string;
  promptLabel: string;
  promptVersion: number;
  model: string;
  provider: ProviderId;
}

export interface HeatmapCellDTO {
  resultId: string;
  testCaseId: string;
  testCaseName: string;
  colKey: string;
  runId: string;
  promptVersion: number;
  promptLabel: string;
  model: string;
  score: number;
  passed: boolean;
  latencyMs: number;
  costUsd: number;
  output: string;
  reasoning: string;
  scores: Record<string, ScoreDetailDTO>;
  prevOutput: string | null;
  prevScore: number | null;
  prevLabel: string | null;
}

export interface HeatmapMatrixDTO {
  columns: HeatmapColumnDTO[];
  rows: Array<{ testCaseId: string; testCaseName: string }>;
  cells: Record<string, HeatmapCellDTO>; // key = `${testCaseId}::${colKey}`
}

export interface ScoreTrendPointDTO {
  runId: string;
  promptLabel: string;
  promptVersion: number;
  promptSlug: string;
  avgScore: number;
  passRate: number;
  totalCostUsd: number;
  avgLatencyMs: number;
  createdAt: string;
}

export interface GalaxyOrbDTO {
  id: string;
  label: string;
  provider: ProviderId;
  model: string;
  promptLabel: string;
  avgScore: number;
  costPer1kUsd: number;
  avgLatencyMs: number;
  volume: number;
  onFrontier: boolean;
}

export interface ProjectAnalyticsDTO {
  scoreTrend: ScoreTrendPointDTO[];
  galaxy: GalaxyOrbDTO[];
  frontier: Array<{ costPer1kUsd: number; avgScore: number; label: string }>;
  latencyPercentiles: Array<{
    model: string;
    p50: number;
    p95: number;
    p99: number;
  }>;
  humanAgreement: {
    totalVotes: number;
    alignedVotes: number;
    agreementPct: number | null;
  };
}

// ================= API KEYS, HUMAN FEEDBACK & CI/CD SCHEMAS =================
export const createApiKeySchema = z.object({
  name: z.string().trim().min(2, 'Key name must be at least 2 characters').max(80),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

export interface ApiKeyDTO {
  id: string;
  projectId: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

export const humanFeedbackSchema = z.object({
  feedback: z.enum(['up', 'down']).nullable(),
});

export type HumanFeedbackInput = z.infer<typeof humanFeedbackSchema>;

export const ciRunRequestSchema = z.object({
  project: z.string().trim().min(1, 'project slug or id is required'),
  prompt: z.string().trim().min(1, 'prompt slug or id is required'),
  version: z.union([z.number().int().min(1), z.literal('latest')]).optional().default('latest'),
  baselineVersion: z.number().int().min(1).optional(),
  dataset: z.string().trim().optional(),
  models: z
    .array(
      z.object({
        provider: providerIdSchema,
        model: z.string().trim().min(1),
      }),
    )
    .min(1)
    .max(6)
    .optional(),
  repeatCount: z.number().int().min(1).max(5).optional().default(1),
  minScore: z.number().min(0).max(1).optional(),
  maxRegressionPct: z.number().min(0).max(100).optional(),
});

export type CiRunRequestInput = z.infer<typeof ciRunRequestSchema>;

export interface CiRunResponseDTO {
  passed: boolean;
  status: 'passed' | 'failed';
  runId: string;
  projectSlug: string;
  promptSlug: string;
  promptLabel: string;
  datasetName: string;
  summary: RunSummaryDTO;
  gateThreshold: number;
  maxRegressionPct: number;
  gateReasons: string[];
  comparison: {
    baselineLabel: string;
    improvedCount: number;
    regressedCount: number;
    unchangedCount: number;
    avgScoreA: number;
    avgScoreB: number;
    avgScoreDelta: number;
    regressionPct: number;
    statisticalNote: string | null;
  } | null;
}

// ================= RUN & RESULT SCHEMAS =================
export const runModelSpecSchema = z.object({
  provider: providerIdSchema,
  model: z.string().trim().min(1),
});

export const createRunSchema = z.object({
  promptId: z.string().min(1, 'Prompt is required'),
  promptVersion: z.number().int().min(1),
  datasetId: z.string().min(1, 'Dataset is required'),
  models: z.array(runModelSpecSchema).min(1, 'Select at least one model').max(6),
  evaluatorIds: z.array(z.string()).optional().default([]),
  repeatCount: z.number().int().min(1).max(5).optional().default(1),
});

export type RunModelSpec = z.infer<typeof runModelSpecSchema>;
export type CreateRunInput = z.infer<typeof createRunSchema>;

export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface ScoreDetailDTO {
  evaluatorId: string;
  evaluatorName: string;
  type: EvaluatorType;
  score: number;
  passed: boolean;
  threshold: number;
  weight: number;
  reasoning: string;
}

export interface ModelRunSummaryDTO {
  provider: ProviderId;
  model: string;
  avgScore: number;
  passRate: number;
  avgLatencyMs: number;
  totalCostUsd: number;
  completedCells: number;
}

export interface RunSummaryDTO {
  avgScore: number;
  passRate: number;
  totalCostUsd: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  perModel: ModelRunSummaryDTO[];
}

export interface RunDTO {
  id: string;
  projectId: string;
  promptId: string;
  promptName: string;
  promptSlug: string;
  promptVersion: number;
  promptLabel: string;
  datasetId: string;
  datasetName: string;
  models: RunModelSpec[];
  evaluatorIds: string[];
  repeatCount: number;
  status: RunStatus;
  totalCells: number;
  completedCells: number;
  executionMode: 'bullmq' | 'local';
  summary: RunSummaryDTO;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface ResultDTO {
  id: string;
  runId: string;
  projectId: string;
  testCaseId: string;
  testCaseName: string;
  input: Record<string, string>;
  expectedOutput: string;
  provider: ProviderId;
  model: string;
  attempt: number;
  output: string;
  usedMock: boolean;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  scores: Record<string, ScoreDetailDTO>;
  avgScore: number;
  passed: boolean;
  humanFeedback: 'up' | 'down' | null;
  error: string | null;
  createdAt: string;
}

// ================= API RESPONSE ENVELOPE =================
export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
