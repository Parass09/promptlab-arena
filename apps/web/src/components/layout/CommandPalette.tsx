import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  FolderKanban,
  GitBranch,
  Database,
  Swords,
  Grid3X3,
  Radar,
  Scale,
  Plus,
  Play,
} from 'lucide-react';
import type { ProjectDTO, RunModelSpec } from '@promptlab/shared';
import { api } from '../../lib/api';
import { useAppStore, type NavSection } from '../../store/useAppStore';

interface CommandPaletteProps {
  projects: ProjectDTO[];
  activeProject: ProjectDTO | null;
}

const NAV_COMMANDS: Array<{ id: NavSection; label: string; kbd: string; icon: typeof Activity }> = [
  { id: 'command-center', label: 'Go to Command Center', kbd: '⌘1', icon: Activity },
  { id: 'projects', label: 'Manage Projects & Workspaces', kbd: '⌘2', icon: FolderKanban },
  { id: 'prompts', label: 'Prompt Lab & Git Timeline', kbd: '⌘3', icon: GitBranch },
  { id: 'datasets', label: 'Test Datasets & Cases', kbd: '⌘4', icon: Database },
  { id: 'arena', label: 'The Arena (Live Multi-Model Battle)', kbd: '⌘5', icon: Swords },
  { id: 'heatmap', label: 'Inspect Test-Case Heatmap', kbd: '⌘6', icon: Grid3X3 },
  { id: 'radar', label: 'Regression Radar & Cost-Quality Galaxy', kbd: '⌘7', icon: Radar },
  { id: 'judge-lab', label: 'Judge Lab & Rubric Calibration', kbd: '⌘8', icon: Scale },
];

function parseModelsFromQuery(q: string): RunModelSpec[] {
  const lower = q.toLowerCase();
  const models: RunModelSpec[] = [];
  if (lower.includes('gpt-4o-mini') || lower.includes('mini')) {
    models.push({ provider: 'openai', model: 'gpt-4o-mini' });
  } else if (lower.includes('gpt') || lower.includes('openai')) {
    models.push({ provider: 'openai', model: 'gpt-4o' });
  }
  if (lower.includes('claude') || lower.includes('sonnet') || lower.includes('anthropic')) {
    models.push({ provider: 'anthropic', model: 'claude-3-5-sonnet' });
  }
  if (lower.includes('flash')) {
    models.push({ provider: 'gemini', model: 'gemini-2.5-flash' });
  } else if (lower.includes('gemini') || lower.includes('google')) {
    models.push({ provider: 'gemini', model: 'gemini-2.5-pro' });
  }
  if (lower.includes('mock')) {
    models.push({ provider: 'mock', model: 'mock-arena-pro' });
  }
  if (models.length === 0) {
    return [
      { provider: 'openai', model: 'gpt-4o' },
      { provider: 'anthropic', model: 'claude-3-5-sonnet' },
      { provider: 'gemini', model: 'gemini-2.5-pro' },
    ];
  }
  return models;
}

export function CommandPalette({ projects, activeProject }: CommandPaletteProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const { cmdkOpen, setCmdkOpen, setActiveNav, setActiveProjectId, setCreateProjectModalOpen, pushLog } =
    useAppStore();

  const promptsQuery = useQuery({
    queryKey: ['prompts', activeProject?.id],
    queryFn: () => api.prompts.list(activeProject!.id),
    enabled: Boolean(activeProject && cmdkOpen),
  });

  const datasetsQuery = useQuery({
    queryKey: ['datasets', activeProject?.id],
    queryFn: () => api.datasets.list(activeProject!.id),
    enabled: Boolean(activeProject && cmdkOpen),
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen(!cmdkOpen);
      } else if (e.key === 'Escape' && cmdkOpen) {
        setCmdkOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cmdkOpen, setCmdkOpen]);

  const parsedLaunch = useMemo(() => {
    const q = search.trim();
    if (!q.toLowerCase().startsWith('run') || !activeProject) return null;
    const prompts = promptsQuery.data?.prompts ?? [];
    const datasets = datasetsQuery.data?.datasets ?? [];
    if (prompts.length === 0 || datasets.length === 0) return null;

    const verMatch = q.match(/\bv(\d+)\b/i);
    const prompt =
      prompts.find((p) => q.toLowerCase().includes(p.slug.toLowerCase())) ?? prompts[0]!;
    const reqVer = verMatch ? Number(verMatch[1]) : prompt.latestVersion;
    const version =
      prompt.versions.find((v) => v.version === reqVer)?.version ?? prompt.latestVersion;

    const dataset =
      datasets.find((d) => q.toLowerCase().includes(d.name.toLowerCase())) ?? datasets[0]!;
    const models = parseModelsFromQuery(q);

    return { prompt, version, dataset, models };
  }, [search, activeProject, promptsQuery.data?.prompts, datasetsQuery.data?.datasets]);

  const quickRunMutation = useMutation({
    mutationFn: () =>
      api.runs.create(activeProject!.id, {
        promptId: parsedLaunch!.prompt.id,
        promptVersion: parsedLaunch!.version,
        datasetId: parsedLaunch!.dataset.id,
        models: parsedLaunch!.models,
        evaluatorIds: [],
        repeatCount: 1,
      }),
    onSuccess: ({ run }) => {
      void qc.invalidateQueries({ queryKey: ['runs', activeProject?.id] });
      setCmdkOpen(false);
      setSearch('');
      setActiveNav('arena');
      pushLog(
        'ok',
        'CMDK::LAUNCHED',
        `Launched ${run.promptSlug}@${run.promptLabel} × ${run.datasetName} (${run.totalCells} cells)`,
      );
    },
  });

  return (
    <AnimatePresence>
      {cmdkOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#05060B]/75 px-4 pt-24 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setCmdkOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-xl border border-[#C6FF3D]/55 bg-[#0D0F1A]/95 shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_38px_rgba(198,255,61,0.16)]"
          >
            <Command className="font-mono text-xs text-[#F4F7FF]" shouldFilter={!parsedLaunch}>
              <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
                <span className="text-base font-extrabold text-[#C6FF3D]">⌘</span>
                <Command.Input
                  autoFocus
                  value={search}
                  onValueChange={setSearch}
                  placeholder='Try "run v3 on support-dataset with gpt + claude + gemini" or jump anywhere...'
                  className="w-full bg-transparent text-sm text-[#F4F7FF] placeholder:text-[#5B647D] focus:outline-none"
                />
                <span className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-[#8B94AD]">
                  ESC
                </span>
              </div>

              <Command.List className="max-h-80 overflow-y-auto p-2">
                <Command.Empty className="py-8 text-center text-xs text-[#8B94AD]">
                  NO MATCHING COMMANDS FOUND
                </Command.Empty>

                {parsedLaunch && (
                  <Command.Group
                    heading="SMART ARENA LAUNCH"
                    className="mb-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:tracking-[0.18em] [&_[cmdk-group-heading]]:text-[#C6FF3D]"
                  >
                    <Command.Item
                      value={search}
                      onSelect={() => quickRunMutation.mutate()}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-[#C6FF3D]/55 bg-[#C6FF3D]/15 px-3 py-3 text-[#C6FF3D]"
                    >
                      <span className="flex items-center gap-2.5 font-bold">
                        <Play className="h-4 w-4" />
                        LAUNCH {parsedLaunch.prompt.slug}@v{parsedLaunch.version} on{' '}
                        {parsedLaunch.dataset.name} ({parsedLaunch.models.map((m) => m.model).join(' + ')})
                      </span>
                      <span className="rounded bg-[#C6FF3D] px-2 py-0.5 text-[10px] font-extrabold text-[#07070B]">
                        {parsedLaunch.dataset.testCaseCount * parsedLaunch.models.length} CELLS ↵
                      </span>
                    </Command.Item>
                  </Command.Group>
                )}

                <Command.Group
                  heading="ACTIONS"
                  className="mb-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:tracking-[0.18em] [&_[cmdk-group-heading]]:text-[#5B647D]"
                >
                  <Command.Item
                    value="new project create workspace"
                    onSelect={() => {
                      setCmdkOpen(false);
                      setCreateProjectModalOpen(true);
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-[#D7DFEF] aria-selected:border aria-selected:border-[#C6FF3D]/45 aria-selected:bg-[#C6FF3D]/15 aria-selected:text-[#C6FF3D]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Plus className="h-3.5 w-3.5" />
                      Create New Project Workspace
                    </span>
                    <span className="text-[10px] uppercase">ACTION</span>
                  </Command.Item>
                </Command.Group>

                {projects.length > 0 && (
                  <Command.Group
                    heading="SWITCH WORKSPACE"
                    className="mb-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:tracking-[0.18em] [&_[cmdk-group-heading]]:text-[#5B647D]"
                  >
                    {projects.map((p) => (
                      <Command.Item
                        key={p.id}
                        value={`project ${p.name} ${p.slug} ${p.environment}`}
                        onSelect={() => {
                          setActiveProjectId(p.id);
                          pushLog('info', 'WORKSPACE::SWITCH', `Active project -> ${p.slug}`);
                          setCmdkOpen(false);
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-[#D7DFEF] aria-selected:bg-[#19F0FF]/12 aria-selected:text-[#19F0FF]"
                      >
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-[#19F0FF]" />
                          {p.name}
                        </span>
                        <span className="text-[10px] uppercase text-[#8B94AD]">{p.environment}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                <Command.Group
                  heading="NAVIGATION"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:tracking-[0.18em] [&_[cmdk-group-heading]]:text-[#5B647D]"
                >
                  {NAV_COMMANDS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Command.Item
                        key={item.id}
                        value={item.label}
                        onSelect={() => {
                          setActiveNav(item.id);
                          setCmdkOpen(false);
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-[#D7DFEF] aria-selected:bg-[#C6FF3D]/12 aria-selected:text-[#C6FF3D]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-3.5 w-3.5" />
                          {item.label}
                        </span>
                        <span className="text-[10px] text-[#66708A]">{item.kbd}</span>
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
