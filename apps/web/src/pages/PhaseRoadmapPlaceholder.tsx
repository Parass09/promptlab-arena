import { motion } from 'framer-motion';
import { Cpu } from 'lucide-react';
import { GlassPanel } from '../components/ui/GlassPanel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { NeonButton } from '../components/ui/NeonButton';
import { useAppStore, type NavSection } from '../store/useAppStore';

const MODULE_META: Record<
  Exclude<NavSection, 'command-center' | 'projects' | 'prompts' | 'datasets' | 'arena' | 'judge-lab'>,
  { phase: string; title: string; summary: string; highlights: string[] }
> = {
  heatmap: {
    phase: 'PHASE 5',
    title: 'TEST-CASE HEATMAP & OUTPUT DIFF DRAWER',
    summary:
      'High-density color-coded matrix (test cases × models/versions) with floating judge reasoning inspector and click-to-diff drawer.',
    highlights: [
      'Virtualized / zoomable grid supporting 500+ evaluation cells',
      'Semantic color coding for regressions vs improvements',
      'Instant side-drawer diff against baseline version output',
    ],
  },
  radar: {
    phase: 'PHASE 5 & 6',
    title: 'REGRESSION RADAR & AUTOMATED QUALITY GATE',
    summary:
      'Animated spider chart morphing across v1/v2/v3 rubric criteria paired with a CI/CD PASS/FAIL regression gate.',
    highlights: [
      'Improved / regressed / unchanged breakdown with score & cost deltas',
      'POST /api/v1/ci/run + `promptlab run` CLI exiting non-zero on failure',
      'Cost vs Quality Galaxy with Pareto efficient frontier curve',
    ],
  },
};

export function PhaseRoadmapPlaceholder({
  section,
}: {
  section: Exclude<
    NavSection,
    'command-center' | 'projects' | 'prompts' | 'datasets' | 'arena' | 'judge-lab'
  >;
}) {
  const meta = MODULE_META[section];
  const { setActiveNav } = useAppStore();

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-3xl pt-6"
    >
      <GlassPanel accent="cyan" glow className="p-8">
        <div className="flex items-center justify-between gap-3">
          <StatusBadge tone="cyan">
            <Cpu className="h-3 w-3" />
            SCHEDULED FOR {meta.phase}
          </StatusBadge>
          <StatusBadge tone="lime">PHASE 1 SHELL READY</StatusBadge>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight">{meta.title}</h1>
        <p className="mt-2 font-mono text-xs leading-relaxed text-[#949FB8]">{meta.summary}</p>

        <div className="mt-6 flex flex-col gap-2.5">
          {meta.highlights.map((h) => (
            <div
              key={h}
              className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#06070C]/80 px-4 py-3 font-mono text-xs text-[#D7DFEF]"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#C6FF3D] shadow-glow-lime" />
              <span>{h}</span>
            </div>
          ))}
        </div>

        <div className="mt-6 flex gap-3">
          <NeonButton variant="lime" size="sm" onClick={() => setActiveNav('command-center')}>
            Back to Command Center
          </NeonButton>
          <NeonButton variant="ghost" size="sm" onClick={() => setActiveNav('projects')}>
            Open Projects
          </NeonButton>
        </div>
      </GlassPanel>
    </motion.div>
  );
}
