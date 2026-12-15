import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowUpRight, FolderPlus, Layers, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
import type { ProjectDTO } from '@promptlab/shared';
import { MODEL_PRICING } from '@promptlab/shared';
import { api } from '../lib/api';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonButton } from '../components/ui/NeonButton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { AnimatedCounter, EmptyState } from '../components/ui/TerminalSkeleton';
import { useAppStore } from '../store/useAppStore';

interface CommandCenterPageProps {
  projects: ProjectDTO[];
  activeProject: ProjectDTO | null;
}

const PULSE_POINTS: Array<[number, number, string, number]> = [
  [44, 178, 'v1.0', 3.4],
  [104, 160, 'v1.2', 3.62],
  [164, 140, 'v1.5', 3.85],
  [224, 112, 'v2.0', 4.1],
  [284, 102, 'v2.4', 4.21],
  [344, 138, 'v3.0', 3.82],
  [404, 92, 'v3.0b', 4.32],
  [464, 76, 'v3.1', 4.54],
  [530, 68, 'v3.2', 4.62],
];

export function CommandCenterPage({ projects, activeProject }: CommandCenterPageProps) {
  const { setActiveNav, setActiveProjectId, setCreateProjectModalOpen, setCmdkOpen } =
    useAppStore();

  const analyticsQuery = useQuery({
    queryKey: ['analytics', activeProject?.id],
    queryFn: () => api.analytics.get(activeProject!.id),
    enabled: Boolean(activeProject),
  });

  const liveTrend = analyticsQuery.data?.analytics.scoreTrend ?? [];
  const plotPoints: Array<[number, number, string, number]> =
    liveTrend.length >= 2
      ? liveTrend.map((pt, i) => {
          const x = 52 + (i / (liveTrend.length - 1)) * 474;
          const score5 = pt.avgScore * 5;
          const y = Math.max(36, Math.min(212, 212 - ((score5 - 2.0) / 3.0) * 176));
          return [Math.round(x), Math.round(y), pt.promptLabel, Number(score5.toFixed(2))];
        })
      : PULSE_POINTS;

  const totalRuns = projects.reduce((acc, p) => acc + p.stats.runCount, 0);
  const scoredProjects = projects.filter((p) => p.stats.lastScore !== null);
  const avgScore =
    liveTrend.length > 0
      ? (liveTrend.reduce((a, p) => a + p.avgScore, 0) / liveTrend.length) * 5
      : scoredProjects.length > 0
        ? (scoredProjects.reduce((a, p) => a + (p.stats.lastScore ?? 0), 0) /
            scoredProjects.length) *
          5
        : 4.42;

  const linePath = plotPoints.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
  const lastPt = plotPoints[plotPoints.length - 1] ?? [530, 68];
  const firstPt = plotPoints[0] ?? [44, 178];
  const areaPath = `${linePath} L ${lastPt[0]} 212 L ${firstPt[0]} 212 Z`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col gap-6"
    >
      {/* HERO HEADER */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] tracking-[0.2em] text-[#19F0FF]">
            TELEMETRY // LIVE EVALUATION PULSE
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">COMMAND CENTER</h1>
            <StatusBadge tone="lime">ALL SYSTEMS NOMINAL</StatusBadge>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <NeonButton variant="ghost" size="sm" onClick={() => setCmdkOpen(true)}>
            <Terminal className="h-3.5 w-3.5 text-[#C6FF3D]" />
            Command Palette (⌘K)
          </NeonButton>
          <NeonButton variant="lime" size="sm" onClick={() => setCreateProjectModalOpen(true)}>
            <FolderPlus className="h-3.5 w-3.5" />
            New Workspace
          </NeonButton>
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <GlassPanel className="p-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-[#8B94AD]">
            ACTIVE WORKSPACES
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-[#F4F7FF]">
            <AnimatedCounter value={projects.length} />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-[#19F0FF]">
            {activeProject ? `Focused: ${activeProject.slug}` : 'Create your first workspace'}
          </div>
        </GlassPanel>

        <GlassPanel accent="lime" className="p-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-[#8B94AD]">
            AVG QUALITY SCORE
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-[#C6FF3D]">
            <AnimatedCounter value={avgScore} decimals={2} suffix=" / 5" />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-[#C6FF3D]">
            ▲ Gate threshold {((activeProject?.defaultGateThreshold ?? 0.8) * 5).toFixed(2)} armed
          </div>
        </GlassPanel>

        <GlassPanel accent="cyan" className="p-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-[#8B94AD]">
            RECORDED EVAL RUNS
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-[#19F0FF]">
            <AnimatedCounter value={totalRuns} />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-[#8B94AD]">
            Multi-model parallel arena ready
          </div>
        </GlassPanel>

        <GlassPanel accent="amber" className="p-4">
          <div className="font-mono text-[10px] tracking-[0.16em] text-[#8B94AD]">
            CONFIGURED MODELS
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-[#FFB020]">
            <AnimatedCounter value={MODEL_PRICING.length} />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-[#8B94AD]">
            OpenAI · Anthropic · Gemini · Mock
          </div>
        </GlassPanel>
      </div>

      {/* LOWER SPLIT: PULSE-LINE + WORKSPACES */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <GlassPanel className="flex flex-col p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-widest text-[#949FB8]">
              <span className="h-3 w-1 rounded-sm bg-[#C6FF3D]" />
              QUALITY PULSE-LINE (BASELINE TELEMETRY)
            </div>
            <StatusBadge tone="cyan">LIVE PREVIEW</StatusBadge>
          </div>

          <svg viewBox="0 0 560 230" className="w-full flex-1">
            <defs>
              <linearGradient id="ccPulseFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C6FF3D" stopOpacity="0.30" />
                <stop offset="100%" stopColor="#C6FF3D" stopOpacity="0" />
              </linearGradient>
              <filter id="ccGlow">
                <feGaussianBlur stdDeviation="3" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {[36, 80, 124, 168, 212].map((y, idx) => (
              <g key={y}>
                <line x1="36" y1={y} x2="544" y2={y} stroke="rgba(255,255,255,0.07)" />
                <text
                  x="6"
                  y={y + 4}
                  fill="#66708A"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="10"
                >
                  {(5.0 - idx * 0.5).toFixed(1)}
                </text>
              </g>
            ))}
            <line
              x1="36"
              y1="124"
              x2="544"
              y2="124"
              stroke="#FF2E88"
              strokeDasharray="5 5"
              strokeWidth="1.2"
              opacity="0.7"
            />
            <text
              x="445"
              y="118"
              fill="#FF5AA3"
              fontFamily="JetBrains Mono, monospace"
              fontSize="9.5"
            >
              GATE MIN 4.00
            </text>

            <path d={areaPath} fill="url(#ccPulseFill)" />
            <motion.path
              d={linePath}
              fill="none"
              stroke="#C6FF3D"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="900"
              filter="url(#ccGlow)"
              initial={{ strokeDashoffset: 900 }}
              animate={{ strokeDashoffset: 0 }}
              transition={{ duration: 1.1, ease: 'easeOut' }}
            />

            {plotPoints.map(([x, y, label, val], idx) => {
              const isDrop = val < 4.0;
              return (
                <g key={`${label}-${idx}`}>
                  <circle cx={x} cy={y} r={isDrop ? 5 : 4} fill={isDrop ? '#FF2E88' : '#C6FF3D'} />
                  <text
                    x={x}
                    y={226}
                    textAnchor="middle"
                    fill="#66708A"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="9"
                  >
                    {label}
                  </text>
                </g>
              );
            })}
          </svg>
        </GlassPanel>

        <GlassPanel className="flex flex-col p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-widest text-[#949FB8]">
              <span className="h-3 w-1 rounded-sm bg-[#19F0FF]" />
              YOUR WORKSPACES
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('projects')}
              className="flex items-center gap-1 font-mono text-[11px] text-[#19F0FF] hover:underline"
            >
              Manage all
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {projects.length === 0 ? (
            <EmptyState
              title="No Workspaces Yet"
              description="Provision a workspace to start versioning prompts and running regression tests."
              actionLabel="Create Workspace"
              onAction={() => setCreateProjectModalOpen(true)}
            />
          ) : (
            <div className="flex flex-col gap-2.5">
              {projects.slice(0, 4).map((project) => {
                const isActive = activeProject?.id === project.id;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => setActiveProjectId(project.id)}
                    className={`flex items-center justify-between rounded-lg border p-3.5 text-left transition-all ${
                      isActive
                        ? 'border-[#C6FF3D]/45 bg-[#C6FF3D]/10'
                        : 'border-white/10 bg-white/[0.025] hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-xs font-bold text-[#F4F7FF]">
                          {project.name}
                        </span>
                        <StatusBadge
                          tone={
                            project.environment === 'production'
                              ? 'lime'
                              : project.environment === 'staging'
                                ? 'cyan'
                                : 'amber'
                          }
                        >
                          {project.environment}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 truncate font-mono text-[10.5px] text-[#8B94AD]">
                        {project.description || 'No description configured'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <div className="text-xs font-bold text-[#C6FF3D]">
                        {project.stats.lastScore !== null
                          ? `${(project.stats.lastScore * 5).toFixed(2)}`
                          : '—'}
                      </div>
                      <div className="text-[10px] text-[#68728C]">
                        {project.stats.runCount} runs
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Model Pricing Quick Strip */}
          <div className="mt-auto pt-4">
            <div className="rounded-lg border border-white/10 bg-[#06070C]/80 p-3 font-mono text-[10.5px]">
              <div className="mb-1.5 flex items-center gap-2 text-[#19F0FF]">
                <Layers className="h-3.5 w-3.5" />
                <span className="font-bold tracking-wider">PHASE 1 FOUNDATION ACTIVE</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#8B94AD]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-[#C6FF3D]" /> httpOnly JWT Auth
                </span>
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-[#19F0FF]" /> Zod + Mongoose CRUD
                </span>
              </div>
            </div>
          </div>
        </GlassPanel>
      </div>
    </motion.div>
  );
}
