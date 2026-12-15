import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Radar, ShieldAlert, Sparkles } from 'lucide-react';
import type { GalaxyOrbDTO, ProjectDTO } from '@promptlab/shared';
import { api } from '../lib/api';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonSelect } from '../components/ui/NeonInput';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, TerminalBootLoader } from '../components/ui/TerminalSkeleton';
import { useAppStore } from '../store/useAppStore';

interface RegressionRadarPageProps {
  project: ProjectDTO | null;
}

const MODEL_COLORS: Record<string, string> = {
  openai: '#19F0FF',
  anthropic: '#C6FF3D',
  gemini: '#FFB020',
  mock: '#FF2E88',
};

export function RegressionRadarPage({ project }: RegressionRadarPageProps) {
  const { setActiveNav } = useAppStore();
  const [runAId, setRunAId] = useState('');
  const [runBId, setRunBId] = useState('');
  const [hoveredOrb, setHoveredOrb] = useState<GalaxyOrbDTO | null>(null);

  const runsQuery = useQuery({
    queryKey: ['runs', project?.id],
    queryFn: () => api.runs.list(project!.id),
    enabled: Boolean(project),
  });

  const analyticsQuery = useQuery({
    queryKey: ['analytics', project?.id],
    queryFn: () => api.analytics.get(project!.id),
    enabled: Boolean(project),
  });

  const completedRuns = useMemo(
    () => (runsQuery.data?.runs ?? []).filter((r) => r.status === 'completed'),
    [runsQuery.data?.runs],
  );

  useEffect(() => {
    if (completedRuns.length >= 2 && (!runAId || !runBId)) {
      // completedRuns is newest-first: pick [1] as baseline A and [0] as candidate B
      setRunAId(completedRuns[1]!.id);
      setRunBId(completedRuns[0]!.id);
    } else if (completedRuns.length === 1 && !runAId) {
      setRunAId(completedRuns[0]!.id);
      setRunBId(completedRuns[0]!.id);
    }
  }, [completedRuns, runAId, runBId]);

  const compareQuery = useQuery({
    queryKey: ['runs-compare', project?.id, runAId, runBId],
    queryFn: () => api.runs.compare(project!.id, runAId, runBId),
    enabled: Boolean(project && runAId && runBId),
  });

  if (!project) {
    return (
      <EmptyState
        title="Select a Workspace First"
        description="Choose a project workspace to inspect Regression Radar, Quality Gates, and the Cost-vs-Quality Galaxy."
      />
    );
  }

  if (runsQuery.isLoading || analyticsQuery.isLoading) {
    return <TerminalBootLoader label="COMPUTING REGRESSION RADAR & PARETO GALAXY..." />;
  }

  if (completedRuns.length === 0) {
    return (
      <EmptyState
        code="NO BASELINE // 0 COMPLETED RUNS"
        title="Run At Least Two Prompt Versions to Compare"
        description="Launch evaluation runs across prompt versions in The Arena to unlock Regression Radar, Quality Gates, and Cost-vs-Quality Galaxy."
        actionLabel="Open The Arena"
        onAction={() => setActiveNav('arena')}
      />
    );
  }

  const cmp = compareQuery.data?.comparison;
  const analytics = analyticsQuery.data?.analytics;

  // Radar Geometry
  const radarAxes = cmp?.radar ?? [];
  const rCx = 215;
  const rCy = 165;
  const rMax = 112;
  const radarPoint = (idx: number, val: number) => {
    const n = Math.max(3, radarAxes.length);
    const ang = -Math.PI / 2 + idx * ((Math.PI * 2) / n);
    return [rCx + Math.cos(ang) * rMax * val, rCy + Math.sin(ang) * rMax * val] as const;
  };
  const polyA = radarAxes.map((a, i) => radarPoint(i, a.scoreA).join(',')).join(' ');
  const polyB = radarAxes.map((a, i) => radarPoint(i, a.scoreB).join(',')).join(' ');

  // Galaxy Geometry
  const orbs = analytics?.galaxy ?? [];
  const maxCost = Math.max(0.5, ...orbs.map((o) => o.costPer1kUsd)) * 1.18;
  const gx = (cost: number) => 56 + (cost / maxCost) * 420;
  const gy = (score: number) => 270 - Math.max(0, Math.min(1, score)) * 228;
  const frontierPts = (analytics?.frontier ?? [])
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${gx(p.costPer1kUsd).toFixed(1)} ${gy(p.avgScore).toFixed(1)}`)
    .join(' ');

  const isImproved = (cmp?.avgScoreDelta ?? 0) >= 0;
  const candColor = cmp?.gatePassed ? '#C6FF3D' : '#FF2E88';
  const candFill = cmp?.gatePassed ? 'rgba(198,255,61,0.22)' : 'rgba(255,46,136,0.24)';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col gap-5"
    >
      {/* HEADER + RUN SELECTORS */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] tracking-[0.2em] text-[#19F0FF]">
            MULTI-DIMENSIONAL REGRESSION ANALYSIS &amp; PARETO FRONTIER
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">REGRESSION RADAR &amp; GALAXY</h1>
            {cmp && (
              <StatusBadge tone={cmp.gatePassed ? 'lime' : 'magenta'}>
                {cmp.runA.promptLabel} → {cmp.runB.promptLabel}
              </StatusBadge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-52">
            <NeonSelect
              label="Baseline Run (A)"
              value={runAId}
              onChange={(e) => setRunAId(e.target.value)}
            >
              {completedRuns.map((r) => (
                <option key={r.id} value={r.id} className="bg-[#0C0D15]">
                  {r.promptLabel} · {r.datasetName} ({(r.summary.avgScore * 100).toFixed(0)}%)
                </option>
              ))}
            </NeonSelect>
          </div>
          <div className="w-52">
            <NeonSelect
              label="Candidate Run (B)"
              value={runBId}
              onChange={(e) => setRunBId(e.target.value)}
            >
              {completedRuns.map((r) => (
                <option key={r.id} value={r.id} className="bg-[#0C0D15]">
                  {r.promptLabel} · {r.datasetName} ({(r.summary.avgScore * 100).toFixed(0)}%)
                </option>
              ))}
            </NeonSelect>
          </div>
        </div>
      </div>

      {/* UPPER ROW: REGRESSION RADAR + QUALITY GATE */}
      {cmp && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* SPIDER RADAR */}
          <GlassPanel className="flex flex-col p-5 lg:col-span-7">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-widest text-[#949FB8]">
                <Radar className="h-4 w-4 text-[#19F0FF]" />
                EVALUATOR CRITERIA SPIDER
              </div>
              <div className="flex gap-4 font-mono text-[10.5px]">
                <span className="text-[#19F0FF]">-- {cmp.runA.promptLabel} BASELINE</span>
                <span style={{ color: candColor }}>■ {cmp.runB.promptLabel} CANDIDATE</span>
              </div>
            </div>

            {radarAxes.length >= 3 ? (
              <svg viewBox="0 0 430 330" className="mx-auto w-full max-w-[460px] flex-1">
                {[0.25, 0.5, 0.75, 1].map((lvl) => (
                  <polygon
                    key={lvl}
                    points={radarAxes.map((_, i) => radarPoint(i, lvl).join(',')).join(' ')}
                    fill="none"
                    stroke="rgba(255,255,255,0.09)"
                  />
                ))}
                {radarAxes.map((ax, i) => {
                  const [x, y] = radarPoint(i, 1);
                  const [lx, ly] = radarPoint(i, 1.24);
                  return (
                    <g key={ax.criterion}>
                      <line x1={rCx} y1={rCy} x2={x} y2={y} stroke="rgba(255,255,255,0.09)" />
                      <text
                        x={lx}
                        y={ly + 3}
                        textAnchor="middle"
                        fill="#A9B4CC"
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="9.5"
                        fontWeight="700"
                      >
                        {ax.criterion.slice(0, 18)}
                      </text>
                    </g>
                  );
                })}
                <polygon
                  points={polyA}
                  fill="rgba(25,240,255,0.10)"
                  stroke="#19F0FF"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
                <motion.polygon
                  key={`${runAId}-${runBId}`}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                  style={{ transformOrigin: `${rCx}px ${rCy}px` }}
                  points={polyB}
                  fill={candFill}
                  stroke={candColor}
                  strokeWidth="2.8"
                />
                {radarAxes.map((ax, i) => {
                  const [x, y] = radarPoint(i, ax.scoreB);
                  return <circle key={ax.criterion} cx={x} cy={y} r="4" fill={candColor} />;
                })}
              </svg>
            ) : (
              <div className="flex flex-1 items-center justify-center font-mono text-xs text-[#8B94AD]">
                Enable at least 3 evaluators to render the spider radar chart.
              </div>
            )}
          </GlassPanel>

          {/* QUALITY GATE WIDGET */}
          <GlassPanel
            accent={cmp.gatePassed ? 'lime' : 'magenta'}
            glow
            className="flex flex-col justify-between gap-4 p-5 lg:col-span-5"
          >
            <div>
              <div className="mb-3 font-mono text-xs font-bold tracking-widest text-[#949FB8]">
                AUTOMATED QUALITY GATE VERDICT
              </div>
              <motion.div
                key={`gate-${cmp.gatePassed}-${runBId}`}
                initial={{ scale: 0.96, opacity: 0.6 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`rounded-xl border p-5 text-center font-mono ${
                  cmp.gatePassed
                    ? 'border-[#C6FF3D]/65 bg-[#C6FF3D]/14 shadow-glow-lime'
                    : 'border-[#FF2E88]/65 bg-[#FF2E88]/16 shadow-glow-magenta'
                }`}
              >
                <div className="flex items-center justify-center gap-2 text-2xl font-extrabold tracking-wider">
                  {cmp.gatePassed ? (
                    <>
                      <CheckCircle2 className="h-7 w-7 text-[#C6FF3D]" />
                      <span className="text-[#C6FF3D]">GATE: PASSED</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-7 w-7 text-[#FF5AA3]" />
                      <span className="text-[#FF5AA3]">GATE: FAILED</span>
                    </>
                  )}
                </div>
                <div className="mt-1.5 text-xs text-[#D7DFEF]">
                  AVG {(cmp.avgScoreA * 5).toFixed(2)} → {(cmp.avgScoreB * 5).toFixed(2)} (
                  <span className={isImproved ? 'text-[#C6FF3D]' : 'text-[#FF5AA3]'}>
                    {isImproved ? '+' : ''}
                    {(cmp.avgScoreDelta * 5).toFixed(2)}
                  </span>
                  )
                </div>
              </motion.div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center font-mono">
              <div className="rounded-lg border border-white/10 bg-[#06070C]/80 p-3">
                <div className="text-[9.5px] text-[#8B94AD]">IMPROVED</div>
                <div className="mt-1 text-2xl font-extrabold text-[#C6FF3D]">
                  {cmp.improvedCount}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#06070C]/80 p-3">
                <div className="text-[9.5px] text-[#8B94AD]">REGRESSED</div>
                <div className="mt-1 text-2xl font-extrabold text-[#FF5AA3]">
                  {cmp.regressedCount}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#06070C]/80 p-3">
                <div className="text-[9.5px] text-[#8B94AD]">UNCHANGED</div>
                <div className="mt-1 text-2xl font-extrabold text-[#19F0FF]">
                  {cmp.unchangedCount}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 font-mono text-[11px]">
              <div className="flex justify-between rounded-lg border border-white/8 bg-[#06070C]/70 px-3 py-2">
                <span className="text-[#8B94AD]">COST / LATENCY DELTA</span>
                <span>
                  <span className={cmp.costDeltaUsd <= 0 ? 'text-[#C6FF3D]' : 'text-[#FFB020]'}>
                    {cmp.costDeltaUsd >= 0 ? '+' : ''}${cmp.costDeltaUsd.toFixed(5)}
                  </span>{' '}
                  ·{' '}
                  <span className={cmp.latencyDeltaMs <= 0 ? 'text-[#C6FF3D]' : 'text-[#FFB020]'}>
                    {cmp.latencyDeltaMs >= 0 ? '+' : ''}
                    {cmp.latencyDeltaMs}ms
                  </span>
                </span>
              </div>

              {cmp.gateReasons.map((reason) => (
                <div
                  key={reason}
                  className="rounded-lg border border-[#FF2E88]/45 bg-[#FF2E88]/12 px-3 py-2 text-[#FF8DC0]"
                >
                  ✗ {reason}
                </div>
              ))}

              {cmp.statisticalNote && (
                <div className="flex items-start gap-2 rounded-lg border border-[#FFB020]/35 bg-[#FFB020]/10 px-3 py-2 text-[10.5px] text-[#FFB020]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{cmp.statisticalNote}</span>
                </div>
              )}
            </div>
          </GlassPanel>
        </div>
      )}

      {/* LOWER ROW: COST vs QUALITY GALAXY + CELL DELTAS */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* COST VS QUALITY GALAXY */}
        <GlassPanel accent="cyan" className="flex flex-col p-5 lg:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-widest text-[#19F0FF]">
              <Sparkles className="h-4 w-4" />
              COST vs QUALITY GALAXY (PARETO EFFICIENT FRONTIER)
            </div>
            <span className="font-mono text-[10px] text-[#8B94AD]">ORB SIZE = VOLUME</span>
          </div>

          <svg viewBox="0 0 510 310" className="w-full flex-1">
            <defs>
              <filter id="galaxyOrbGlow">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* Grid lines */}
            {[0.25, 0.5, 0.75, 1].map((s) => (
              <g key={s}>
                <line
                  x1="56"
                  y1={gy(s)}
                  x2="486"
                  y2={gy(s)}
                  stroke="rgba(255,255,255,0.07)"
                  strokeDasharray="3 4"
                />
                <text
                  x="10"
                  y={gy(s) + 4}
                  fill="#68728C"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="9.5"
                >
                  {(s * 100).toFixed(0)}%
                </text>
              </g>
            ))}
            <line x1="56" y1="36" x2="56" y2="270" stroke="rgba(255,255,255,0.12)" />
            <line x1="56" y1="270" x2="486" y2="270" stroke="rgba(255,255,255,0.12)" />
            <text x="58" y="294" fill="#68728C" fontFamily="JetBrains Mono" fontSize="9.5">
              $0 / 1k calls
            </text>
            <text x="235" y="294" fill="#68728C" fontFamily="JetBrains Mono" fontSize="9.5">
              ${(maxCost / 2).toFixed(2)} / 1k
            </text>
            <text x="415" y="294" fill="#68728C" fontFamily="JetBrains Mono" fontSize="9.5">
              ${maxCost.toFixed(2)} / 1k
            </text>

            {/* Pareto Efficient Frontier */}
            {frontierPts && (
              <path
                d={frontierPts}
                fill="none"
                stroke="#19F0FF"
                strokeWidth="2.2"
                strokeDasharray="6 4"
                filter="url(#galaxyOrbGlow)"
              />
            )}

            {/* Glowing Orbs */}
            {orbs.map((orb, idx) => {
              const cx = gx(orb.costPer1kUsd);
              const cy = gy(orb.avgScore);
              const r = Math.max(8, Math.min(20, 7 + Math.sqrt(orb.volume) * 2.5));
              const col = orb.onFrontier ? '#C6FF3D' : MODEL_COLORS[orb.provider] ?? '#19F0FF';
              const showLabel = orb.onFrontier || orb.promptLabel === 'v3' || orb.promptLabel === 'v1';
              const labelY = idx % 2 === 0 ? cy - r - 6 : cy + r + 12;
              return (
                <g
                  key={orb.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredOrb(orb)}
                  onMouseLeave={() => setHoveredOrb(null)}
                >
                  {orb.onFrontier && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r + 6}
                      fill="none"
                      stroke="#C6FF3D"
                      strokeWidth="1.2"
                      opacity="0.45"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill={col}
                    fillOpacity="0.28"
                    stroke={col}
                    strokeWidth="2"
                    filter="url(#galaxyOrbGlow)"
                  />
                  {showLabel && (
                    <text
                      x={cx}
                      y={labelY}
                      textAnchor="middle"
                      fill={orb.onFrontier ? '#C6FF3D' : '#C8D2E8'}
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="9"
                    >
                      {orb.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          <div className="mt-2 min-h-[28px] rounded-lg border border-white/8 bg-[#06070C]/80 px-3 py-1.5 font-mono text-[11px] text-[#9BA4BC]">
            {hoveredOrb ? (
              <span>
                <strong className="text-[#C6FF3D]">{hoveredOrb.label}</strong> · Quality{' '}
                <strong className="text-white">{(hoveredOrb.avgScore * 100).toFixed(1)}%</strong> ·
                Cost{' '}
                <strong className="text-[#19F0FF]">
                  ${hoveredOrb.costPer1kUsd.toFixed(2)}/1k calls
                </strong>{' '}
                · Latency <strong>{hoveredOrb.avgLatencyMs}ms</strong> · {hoveredOrb.volume} calls{' '}
                {hoveredOrb.onFrontier ? '★ ON EFFICIENT FRONTIER' : ''}
              </span>
            ) : (
              'Hover any glowing orb to inspect model/version cost-efficiency & Pareto status.'
            )}
          </div>
        </GlassPanel>

        {/* PAIRED CASE DELTAS */}
        <GlassPanel className="flex flex-col p-5 lg:col-span-5">
          <div className="mb-3 font-mono text-xs font-bold tracking-widest text-[#949FB8]">
            CASE-BY-CASE SCORE DELTAS ({cmp?.totalPairs ?? 0})
          </div>
          <div className="flex max-h-[340px] flex-col gap-2 overflow-y-auto pr-1">
            {(cmp?.cells ?? []).map((cell) => (
              <div
                key={cell.key}
                className="flex items-center justify-between rounded-lg border border-white/8 bg-[#06070C]/80 px-3 py-2.5 font-mono text-[11px]"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate font-bold text-[#F4F7FF]">{cell.testCaseName}</div>
                  <div className="text-[10px] text-[#68728C]">
                    {cell.model} · {(cell.scoreA * 100).toFixed(0)}% →{' '}
                    {(cell.scoreB * 100).toFixed(0)}%
                  </div>
                </div>
                <StatusBadge
                  tone={
                    cell.status === 'improved'
                      ? 'lime'
                      : cell.status === 'regressed'
                        ? 'magenta'
                        : 'cyan'
                  }
                >
                  {cell.delta >= 0 ? '+' : ''}
                  {(cell.delta * 100).toFixed(0)}%
                </StatusBadge>
              </div>
            ))}
          </div>
        </GlassPanel>
      </div>

      {/* LATENCY PERCENTILES ANALYTICS (P50 / P95 / P99) */}
      {(analytics?.latencyPercentiles?.length ?? 0) > 0 && (() => {
        const latRows = analytics!.latencyPercentiles;
        const maxMs = Math.max(400, ...latRows.map((l) => l.p99));
        return (
          <GlassPanel className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs font-bold tracking-widest text-[#949FB8]">
                LATENCY PERCENTILES BY MODEL (P50 / P95 / P99)
              </div>
              <div className="flex gap-4 font-mono text-[10px]">
                <span className="text-[#C6FF3D]">■ P50 MEDIAN</span>
                <span className="text-[#19F0FF]">■ P95</span>
                <span className="text-[#FFB020]">■ P99 TAIL</span>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {latRows.map((row) => (
                <div
                  key={row.model}
                  className="rounded-lg border border-white/10 bg-[#06070C]/80 p-3.5 font-mono text-xs"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="font-bold text-white">{row.model}</span>
                    <span className="text-[10.5px] text-[#FFB020]">p99 {row.p99}ms</span>
                  </div>
                  {(
                    [
                      ['P50', row.p50, '#C6FF3D'],
                      ['P95', row.p95, '#19F0FF'],
                      ['P99', row.p99, '#FFB020'],
                    ] as const
                  ).map(([lbl, val, col]) => (
                    <div key={lbl} className="mb-1.5 last:mb-0">
                      <div className="mb-0.5 flex justify-between text-[10px]">
                        <span className="text-[#8B94AD]">{lbl}</span>
                        <span style={{ color: col }}>{val}ms</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.round((val / maxMs) * 100))}%`,
                            backgroundColor: col,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </GlassPanel>
        );
      })()}
    </motion.div>
  );
}
