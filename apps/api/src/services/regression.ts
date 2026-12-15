import type {
  CompareCellDiffDTO,
  GalaxyOrbDTO,
  RadarCriterionPointDTO,
  ResultDTO,
  RunComparisonDTO,
  RunDTO,
} from '@promptlab/shared';

export interface GatePolicyConfig {
  defaultGateThreshold: number;
  maxRegressionPct: number;
}

/**
 * Pure regression comparison engine comparing Run A (baseline) vs Run B (candidate).
 */
export function compareRunResults(
  runA: RunDTO,
  resultsA: ResultDTO[],
  runB: RunDTO,
  resultsB: ResultDTO[],
  gate: GatePolicyConfig,
): RunComparisonDTO {
  // Average repeat attempts per (testCaseId, model) for each run
  const groupByKey = (list: ResultDTO[]) => {
    const map = new Map<string, ResultDTO[]>();
    for (const r of list) {
      const k = `${r.testCaseId}::${r.model}`;
      const arr = map.get(k) ?? [];
      arr.push(r);
      map.set(k, arr);
    }
    return map;
  };

  const mapA = groupByKey(resultsA);
  const mapB = groupByKey(resultsB);

  const cells: CompareCellDiffDTO[] = [];
  let improvedCount = 0;
  let regressedCount = 0;
  let unchangedCount = 0;

  for (const [key, listB] of mapB.entries()) {
    const listA = mapA.get(key);
    if (!listA || listA.length === 0) continue;

    const firstA = listA[0]!;
    const firstB = listB[0]!;
    const scoreA = Number((listA.reduce((s, r) => s + r.avgScore, 0) / listA.length).toFixed(4));
    const scoreB = Number((listB.reduce((s, r) => s + r.avgScore, 0) / listB.length).toFixed(4));
    const delta = Number((scoreB - scoreA).toFixed(4));
    const latencyA = Math.round(listA.reduce((s, r) => s + r.latencyMs, 0) / listA.length);
    const latencyB = Math.round(listB.reduce((s, r) => s + r.latencyMs, 0) / listB.length);
    const costA = Number((listA.reduce((s, r) => s + r.costUsd, 0) / listA.length).toFixed(6));
    const costB = Number((listB.reduce((s, r) => s + r.costUsd, 0) / listB.length).toFixed(6));

    const passA = listA.every((r) => r.passed);
    const passB = listB.every((r) => r.passed);
    let status: 'improved' | 'regressed' | 'unchanged' = 'unchanged';
    if (delta >= 0.03 || (!passA && passB)) {
      status = 'improved';
      improvedCount += 1;
    } else if (delta <= -0.05 || (passA && !passB)) {
      status = 'regressed';
      regressedCount += 1;
    } else {
      unchangedCount += 1;
    }

    cells.push({
      key,
      testCaseId: firstB.testCaseId,
      testCaseName: firstB.testCaseName,
      model: firstB.model,
      provider: firstB.provider,
      scoreA,
      scoreB,
      delta,
      status,
      outputA: firstA.output,
      outputB: firstB.output,
      latencyA,
      latencyB,
      costA,
      costB,
    });
  }

  cells.sort((a, b) => a.delta - b.delta);

  const totalPairs = cells.length;
  const avgScoreA =
    resultsA.length > 0
      ? Number((resultsA.reduce((s, r) => s + r.avgScore, 0) / resultsA.length).toFixed(4))
      : runA.summary.avgScore;
  const avgScoreB =
    resultsB.length > 0
      ? Number((resultsB.reduce((s, r) => s + r.avgScore, 0) / resultsB.length).toFixed(4))
      : runB.summary.avgScore;
  const avgScoreDelta = Number((avgScoreB - avgScoreA).toFixed(4));

  const costA = resultsA.reduce((s, r) => s + r.costUsd, 0);
  const costB = resultsB.reduce((s, r) => s + r.costUsd, 0);
  const costDeltaUsd = Number((costB - costA).toFixed(6));

  const latA = resultsA.length
    ? Math.round(resultsA.reduce((s, r) => s + r.latencyMs, 0) / resultsA.length)
    : runA.summary.avgLatencyMs;
  const latB = resultsB.length
    ? Math.round(resultsB.reduce((s, r) => s + r.latencyMs, 0) / resultsB.length)
    : runB.summary.avgLatencyMs;
  const latencyDeltaMs = latB - latA;

  const regressionPct =
    totalPairs > 0 ? Number(((regressedCount / totalPairs) * 100).toFixed(1)) : 0;

  // Quality Gate evaluation
  const gateReasons: string[] = [];
  if (avgScoreB < gate.defaultGateThreshold) {
    gateReasons.push(
      `Candidate avg score ${(avgScoreB * 100).toFixed(1)}% is below gate minimum ${(gate.defaultGateThreshold * 100).toFixed(0)}%.`,
    );
  }
  if (regressionPct > gate.maxRegressionPct) {
    gateReasons.push(
      `Regression rate ${regressionPct}% (${regressedCount}/${totalPairs}) exceeds max allowed ${gate.maxRegressionPct}%.`,
    );
  }
  const gatePassed = gateReasons.length === 0;

  // Radar criteria aggregation across evaluator names
  const evalMapA = new Map<string, number[]>();
  const evalMapB = new Map<string, number[]>();
  for (const r of resultsA) {
    for (const sc of Object.values(r.scores ?? {})) {
      const arr = evalMapA.get(sc.evaluatorName) ?? [];
      arr.push(sc.score);
      evalMapA.set(sc.evaluatorName, arr);
    }
  }
  for (const r of resultsB) {
    for (const sc of Object.values(r.scores ?? {})) {
      const arr = evalMapB.get(sc.evaluatorName) ?? [];
      arr.push(sc.score);
      evalMapB.set(sc.evaluatorName, arr);
    }
  }

  const criteriaNames = Array.from(new Set([...evalMapA.keys(), ...evalMapB.keys()])).slice(0, 8);
  const radar: RadarCriterionPointDTO[] = criteriaNames.map((name) => {
    const aArr = evalMapA.get(name) ?? [];
    const bArr = evalMapB.get(name) ?? [];
    return {
      criterion: name,
      scoreA: aArr.length ? Number((aArr.reduce((s, x) => s + x, 0) / aArr.length).toFixed(3)) : 0,
      scoreB: bArr.length ? Number((bArr.reduce((s, x) => s + x, 0) / bArr.length).toFixed(3)) : 0,
    };
  });

  const statisticalNote =
    totalPairs < 20
      ? `Small sample note (n=${totalPairs} paired cells): score deltas within ±3% may reflect LLM variance; consider running repeatCount >= 3 or expanding dataset to 30+ cases.`
      : null;

  return {
    runA,
    runB,
    improvedCount,
    regressedCount,
    unchangedCount,
    totalPairs,
    avgScoreA,
    avgScoreB,
    avgScoreDelta,
    costDeltaUsd,
    latencyDeltaMs,
    regressionPct,
    gateThreshold: gate.defaultGateThreshold,
    maxRegressionPct: gate.maxRegressionPct,
    gatePassed,
    gateReasons,
    statisticalNote,
    radar,
    cells,
  };
}

/**
 * Marks Pareto-optimal (non-dominated) orbs on the Cost vs Quality frontier.
 */
export function markParetoFrontier(orbs: GalaxyOrbDTO[]): {
  orbs: GalaxyOrbDTO[];
  frontier: Array<{ costPer1kUsd: number; avgScore: number; label: string }>;
} {
  const sorted = [...orbs].sort((a, b) => a.costPer1kUsd - b.costPer1kUsd);
  let bestScore = -1;
  const frontierIds = new Set<string>();
  const frontier: Array<{ costPer1kUsd: number; avgScore: number; label: string }> = [];

  for (const orb of sorted) {
    if (orb.avgScore > bestScore + 0.005) {
      bestScore = orb.avgScore;
      frontierIds.add(orb.id);
      frontier.push({
        costPer1kUsd: orb.costPer1kUsd,
        avgScore: orb.avgScore,
        label: orb.label,
      });
    }
  }

  return {
    orbs: orbs.map((o) => ({ ...o, onFrontier: frontierIds.has(o.id) })),
    frontier,
  };
}
