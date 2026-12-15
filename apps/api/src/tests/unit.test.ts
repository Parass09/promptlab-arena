import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCostUsd,
  extractVariables,
  interpolateTemplate,
  type GalaxyOrbDTO,
  type ResultDTO,
  type RunDTO,
} from '@promptlab/shared';
import { runEvaluators } from '../evaluators/index.js';
import { computeEmbeddingSimilarity, cosineSimilarity } from '../evaluators/embedding.js';
import { runJudgeTest } from '../evaluators/llmJudge.js';
import { compareRunResults, markParetoFrontier } from '../services/regression.js';

describe('Variable Interpolation Engine', () => {
  it('extracts unique variables in order across system and user prompts', () => {
    const vars = extractVariables(
      'Follow {{ refund_policy }} strictly.',
      'Ticket: {{ticket}}. Re-check {{refund_policy}} for {{order_id}}.',
    );
    assert.deepEqual(vars, ['refund_policy', 'ticket', 'order_id']);
  });

  it('interpolates templates and reports missing required variables', () => {
    const ok = interpolateTemplate('Hello {{user}}, order {{id}} is ready.', {
      user: 'Paras',
      id: '9841',
    });
    assert.equal(ok.rendered, 'Hello Paras, order 9841 is ready.');
    assert.deepEqual(ok.missingVariables, []);

    const bad = interpolateTemplate('Hello {{user}}, policy {{policy}}.', {
      user: 'Paras',
      policy: '   ',
    });
    assert.deepEqual(bad.missingVariables, ['policy']);
  });
});

describe('Cost Calculation', () => {
  it('computes accurate USD cost from per-1M pricing table', () => {
    // GPT-4o: $2.50 / 1M input, $10.00 / 1M output
    const gptCost = calculateCostUsd('gpt-4o', 1_000_000, 1_000_000);
    assert.equal(gptCost, 12.5);

    // Claude 3.5 Sonnet: $3.00 / 1M input, $15.00 / 1M output
    const claudeCost = calculateCostUsd('claude-3-5-sonnet', 500_000, 100_000);
    assert.equal(claudeCost, 3.0);

    // Gemini 2.5 Flash: $0.15 / 1M input, $0.60 / 1M output
    const flashCost = calculateCostUsd('gemini-2.5-flash', 200_000, 50_000);
    assert.equal(flashCost, 0.06);
  });
});

describe('Pluggable Evaluators (Rules, Embedding, LLM-as-Judge)', () => {
  it('scores all 7 rule-based evaluators accurately', async () => {
    const validOutput = JSON.stringify({
      decision: 'eligible',
      policy_window_days: 30,
      citation: 'Refund Policy §4.2',
      reply: 'Your order qualifies under §4.2.',
    });

    const evalRes = await runEvaluators(
      {
        output: validOutput,
        expectedOutput: validOutput,
        input: { ticket: 'Order #1' },
        renderedPrompt: 'Check refund',
      },
      [
        { id: '1', name: 'Exact', type: 'exact_match', threshold: 1, weight: 1, config: {} },
        {
          id: '2',
          name: 'Contains',
          type: 'contains',
          threshold: 1,
          weight: 1,
          config: { substrings: ['eligible', '§4.2'] },
        },
        {
          id: '3',
          name: 'NoFences',
          type: 'not_contains',
          threshold: 1,
          weight: 1,
          config: { substrings: ['```'] },
        },
        {
          id: '4',
          name: 'Regex',
          type: 'regex',
          threshold: 1,
          weight: 1,
          config: { pattern: '§\\d+\\.\\d+' },
        },
        { id: '5', name: 'ValidJSON', type: 'valid_json', threshold: 1, weight: 1, config: {} },
        {
          id: '6',
          name: 'Schema',
          type: 'json_schema',
          threshold: 1,
          weight: 1,
          config: {
            required: ['decision', 'policy_window_days'],
            properties: {
              decision: { type: 'string', enum: ['eligible', 'ineligible'] },
              policy_window_days: { type: 'number' },
            },
          },
        },
        {
          id: '7',
          name: 'MaxLen',
          type: 'max_length',
          threshold: 1,
          weight: 1,
          config: { maxChars: 400 },
        },
      ],
    );

    assert.equal(evalRes.passed, true);
    assert.equal(evalRes.avgScore, 1);

    // Verify fenced JSON fails strict valid_json and not_contains
    const fencedRes = await runEvaluators(
      {
        output: '```json\n{"decision":"eligible"}\n```',
        expectedOutput: '',
        input: {},
        renderedPrompt: '',
      },
      [
        { id: 'v', name: 'ValidJSON', type: 'valid_json', threshold: 0.9, weight: 1, config: {} },
        {
          id: 'n',
          name: 'NoFences',
          type: 'not_contains',
          threshold: 1,
          weight: 1,
          config: { substrings: ['```'] },
        },
      ],
    );
    assert.equal(fencedRes.passed, false);
    assert.ok(fencedRes.scores['v']!.score < 0.5);
  });

  it('computes cosine similarity and pairwise anti-bias judge verdicts', async () => {
    assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
    assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);

    const same = await computeEmbeddingSimilarity(
      'Refund Policy §4.2 allows 30-day returns',
      'Refund Policy §4.2 allows 30-day returns',
    );
    const diff = await computeEmbeddingSimilarity(
      'Completely unrelated quantum physics essay',
      'Refund Policy §4.2 allows 30-day returns',
    );
    assert.ok(same.similarity > 0.95);
    assert.ok(diff.similarity < 0.35);

    const verdict = await runJudgeTest({
      mode: 'pairwise',
      promptContext: 'Evaluate refund eligibility in raw JSON',
      outputA:
        '{"decision":"eligible","policy_window_days":30,"citation":"Refund Policy §4.2","reply":"Full refund approved."}',
      outputB: '```json\n{"decision":"eligible","note":"probably ok"}\n```',
      expectedOutput: '{"decision":"eligible","policy_window_days":30,"citation":"Refund Policy §4.2"}',
      criteria: [
        { id: 'acc', name: 'Policy Accuracy', description: 'Cite §4.2', weight: 50 },
        { id: 'fmt', name: 'Strict JSON Format', description: 'Raw JSON only', weight: 50 },
      ],
      judgeProvider: 'anthropic',
      judgeModel: 'claude-3-5-sonnet',
      judgeSamples: 2,
      pairwiseSwap: true,
      requireReasoningFirst: true,
    });

    assert.equal(verdict.winner, 'A');
    assert.equal(verdict.swapConsistent, true);
    assert.ok(verdict.score > (verdict.scoreB ?? 0));
  });
});

describe('Regression Comparison & Pareto Frontier', () => {
  function mockRun(label: string, version: number): RunDTO {
    return {
      id: `run-${version}`,
      projectId: 'proj-1',
      promptId: 'prompt-1',
      promptName: 'refund-copilot',
      promptSlug: 'refund-copilot',
      promptVersion: version,
      promptLabel: label,
      datasetId: 'ds-1',
      datasetName: 'support-dataset',
      models: [{ provider: 'openai', model: 'gpt-4o' }],
      evaluatorIds: [],
      repeatCount: 1,
      status: 'completed',
      totalCells: 2,
      completedCells: 2,
      executionMode: 'local',
      summary: { avgScore: 0.9, passRate: 1, totalCostUsd: 0.01, avgLatencyMs: 300, p95LatencyMs: 400, perModel: [] },
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
  }

  function mockResult(testCaseId: string, score: number, passed: boolean): ResultDTO {
    return {
      id: `res-${testCaseId}-${score}`,
      runId: 'run-1',
      projectId: 'proj-1',
      testCaseId,
      testCaseName: testCaseId,
      input: {},
      expectedOutput: '',
      provider: 'openai',
      model: 'gpt-4o',
      attempt: 1,
      output: '{}',
      usedMock: true,
      latencyMs: 300,
      inputTokens: 100,
      outputTokens: 50,
      costUsd: 0.001,
      scores: {},
      avgScore: score,
      passed,
      humanFeedback: null,
      error: null,
      createdAt: new Date().toISOString(),
    };
  }

  it('detects regressions and fails quality gate when thresholds are breached', () => {
    const cmp = compareRunResults(
      mockRun('v2', 2),
      [mockResult('TC-1', 0.95, true), mockResult('TC-2', 0.92, true)],
      mockRun('v3', 3),
      [mockResult('TC-1', 0.55, false), mockResult('TC-2', 0.94, true)],
      { defaultGateThreshold: 0.8, maxRegressionPct: 10 },
    );

    assert.equal(cmp.regressedCount, 1);
    assert.equal(cmp.gatePassed, false);
    assert.ok(cmp.gateReasons.length >= 1);
    assert.ok(cmp.statisticalNote !== null);
  });

  it('marks true Pareto-optimal orbs on the Cost-vs-Quality efficient frontier', () => {
    const sampleOrbs: GalaxyOrbDTO[] = [
      { id: 'cheap-good', label: 'Flash', provider: 'gemini', model: 'gemini-2.5-flash', promptLabel: 'v3', avgScore: 0.84, costPer1kUsd: 0.4, avgLatencyMs: 200, volume: 10, onFrontier: false },
      { id: 'mid-dominated', label: 'Dominated', provider: 'openai', model: 'gpt-4o', promptLabel: 'v1', avgScore: 0.72, costPer1kUsd: 2.0, avgLatencyMs: 500, volume: 10, onFrontier: false },
      { id: 'best-quality', label: 'Sonnet', provider: 'anthropic', model: 'claude-3-5-sonnet', promptLabel: 'v3', avgScore: 0.96, costPer1kUsd: 3.2, avgLatencyMs: 420, volume: 10, onFrontier: false },
    ];
    const { orbs, frontier } = markParetoFrontier(sampleOrbs);
    assert.equal(frontier.length, 2);
    assert.equal(orbs.find((o) => o.id === 'cheap-good')?.onFrontier, true);
    assert.equal(orbs.find((o) => o.id === 'mid-dominated')?.onFrontier, false);
    assert.equal(orbs.find((o) => o.id === 'best-quality')?.onFrontier, true);
  });
});
