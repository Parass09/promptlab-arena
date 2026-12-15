#!/usr/bin/env node
import { MODEL_PRICING, type CiRunResponseDTO, type RunModelSpec } from '@promptlab/shared';

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  lime: '\x1b[92m',
  cyan: '\x1b[96m',
  magenta: '\x1b[95m',
  amber: '\x1b[93m',
};

function printUsage(): void {
  console.log(`
${C.bold}${C.lime}PROMPTLAB ARENA CLI${C.reset} v1.0.0 — Automated Prompt Regression Gate

${C.cyan}Usage:${C.reset}
  promptlab run --project <slug> --prompt <slug> [options]

${C.cyan}Options:${C.reset}
  --project <slug|id>        Project workspace slug or ID (required)
  --prompt <slug|id>         Prompt slug or ID (required)
  --version <n|latest>       Prompt version to test (default: latest)
  --baseline <n>             Baseline prompt version for regression diff
  --dataset <name|id>        Dataset name or ID (default: latest dataset)
  --models <m1,m2>           Comma-separated models (e.g. gpt-4o,claude-3-5-sonnet,gemini-2.5-pro)
  --repeat <n>               Repeat count per test case (1..5, default: 1)
  --min-score <0..1>         Override quality gate minimum avg score (e.g. 0.8)
  --max-regression <0..100>  Override max allowed regression % (e.g. 10)
  --api-key <key>            API key (or set PROMPTLAB_API_KEY env var)
  --url <apiBaseUrl>         API base URL (default: http://localhost:4000/api/v1 or PROMPTLAB_API_URL)
  --json                     Print raw JSON output

${C.cyan}Exit codes:${C.reset}
  0  Quality gate PASSED
  1  Quality gate FAILED (regression detected or score below threshold)
  2  Configuration, auth, or network error
`);
}

function parseFlags(argv: string[]): Record<string, string | boolean> {
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

function resolveModels(raw?: string): RunModelSpec[] | undefined {
  if (!raw) return undefined;
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return undefined;

  return list.map((name) => {
    const found = MODEL_PRICING.find((m) => m.model.toLowerCase() === name.toLowerCase());
    if (found) return { provider: found.provider, model: found.model };
    if (name.startsWith('claude')) return { provider: 'anthropic', model: name };
    if (name.startsWith('gemini')) return { provider: 'gemini', model: name };
    if (name.startsWith('mock')) return { provider: 'mock', model: name };
    return { provider: 'openai', model: name };
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  const command = args[0];
  if (command !== 'run') {
    console.error(`${C.magenta}Unknown command "${command}". Expected: promptlab run ...${C.reset}`);
    process.exit(2);
  }

  const flags = parseFlags(args.slice(1));
  const project = typeof flags.project === 'string' ? flags.project : '';
  const prompt = typeof flags.prompt === 'string' ? flags.prompt : '';
  const apiKey =
    (typeof flags['api-key'] === 'string' ? flags['api-key'] : '') ||
    process.env.PROMPTLAB_API_KEY ||
    '';
  const baseUrl = (
    (typeof flags.url === 'string' ? flags.url : '') ||
    process.env.PROMPTLAB_API_URL ||
    'http://localhost:4000/api/v1'
  ).replace(/\/+$/, '');
  const jsonOutput = flags.json === true;

  if (!project || !prompt) {
    console.error(`${C.magenta}Error: --project and --prompt are required.${C.reset}`);
    process.exit(2);
  }
  if (!apiKey) {
    console.error(
      `${C.magenta}Error: API key required via --api-key or PROMPTLAB_API_KEY env var.${C.reset}`,
    );
    process.exit(2);
  }

  const payload: Record<string, unknown> = {
    project,
    prompt,
    version:
      typeof flags.version === 'string' && flags.version !== 'latest'
        ? Number(flags.version)
        : 'latest',
  };
  if (typeof flags.baseline === 'string') payload.baselineVersion = Number(flags.baseline);
  if (typeof flags.dataset === 'string') payload.dataset = flags.dataset;
  if (typeof flags.repeat === 'string') payload.repeatCount = Number(flags.repeat);
  if (typeof flags['min-score'] === 'string') payload.minScore = Number(flags['min-score']);
  if (typeof flags['max-regression'] === 'string') {
    payload.maxRegressionPct = Number(flags['max-regression']);
  }
  const models = resolveModels(typeof flags.models === 'string' ? flags.models : undefined);
  if (models) payload.models = models;

  if (!jsonOutput) {
    console.log(
      `${C.cyan}▸ PROMPTLAB ARENA CI${C.reset} :: Running ${C.bold}${prompt}@${String(payload.version)}${C.reset} on project ${C.bold}${project}${C.reset}...`,
    );
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/ci/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error(`${C.magenta}Network error calling ${baseUrl}/ci/run:${C.reset}`, (err as Error).message);
    process.exit(2);
  }

  if (!res.ok) {
    const errText = await res.text();
    console.error(`${C.magenta}CI API error (${res.status}):${C.reset} ${errText}`);
    process.exit(2);
  }

  const data = (await res.json()) as CiRunResponseDTO;

  if (jsonOutput) {
    console.log(JSON.stringify(data, null, 2));
    process.exit(data.passed ? 0 : 1);
  }

  console.log('');
  console.log(
    `  Run ID:      ${C.dim}${data.runId}${C.reset}  (${data.promptSlug}@${data.promptLabel} × ${data.datasetName})`,
  );
  console.log(
    `  Avg Score:   ${C.bold}${(data.summary.avgScore * 100).toFixed(1)}%${C.reset}  (gate min ${(data.gateThreshold * 100).toFixed(0)}%)`,
  );
  console.log(
    `  Pass Rate:   ${(data.summary.passRate * 100).toFixed(1)}%   Latency P95: ${data.summary.p95LatencyMs}ms   Cost: $${data.summary.totalCostUsd.toFixed(5)}`,
  );

  if (data.summary.perModel.length > 0) {
    console.log('');
    console.log(`  ${C.cyan}MODEL BREAKDOWN:${C.reset}`);
    for (const m of data.summary.perModel) {
      console.log(
        `    • ${m.model.padEnd(20)} score=${(m.avgScore * 100).toFixed(1)}%  pass=${(m.passRate * 100).toFixed(0)}%  avg=${m.avgLatencyMs}ms  cost=$${m.totalCostUsd.toFixed(5)}`,
      );
    }
  }

  if (data.comparison) {
    const c = data.comparison;
    const sign = c.avgScoreDelta >= 0 ? '+' : '';
    console.log('');
    console.log(
      `  ${C.cyan}REGRESSION REPORT (${c.baselineLabel} → ${data.promptLabel}):${C.reset} ${C.lime}${c.improvedCount} improved${C.reset}, ${C.magenta}${c.regressedCount} regressed${C.reset}, ${c.unchangedCount} unchanged (${(c.avgScoreA * 5).toFixed(2)} → ${(c.avgScoreB * 5).toFixed(2)}, ${sign}${(c.avgScoreDelta * 5).toFixed(2)})`,
    );
    if (c.statisticalNote) {
      console.log(`  ${C.amber}⚠ ${c.statisticalNote}${C.reset}`);
    }
  }

  console.log('');
  if (data.passed) {
    console.log(`${C.bold}${C.lime}✓ QUALITY GATE: PASSED — Ready to deploy.${C.reset}`);
    process.exit(0);
  } else {
    console.log(`${C.bold}${C.magenta}✗ QUALITY GATE: FAILED — Blocking release.${C.reset}`);
    for (const r of data.gateReasons) {
      console.log(`  ${C.magenta}• ${r}${C.reset}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
