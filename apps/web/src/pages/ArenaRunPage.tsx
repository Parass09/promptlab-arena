import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Swords,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  MODEL_PRICING,
  type EvaluatorType,
  type ProjectDTO,
  type ResultDTO,
  type RunDTO,
  type RunModelSpec,
} from '@promptlab/shared';
import { api, ApiClientError } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonButton } from '../components/ui/NeonButton';
import { NeonInput, NeonSelect } from '../components/ui/NeonInput';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, TerminalBootLoader } from '../components/ui/TerminalSkeleton';

interface ArenaRunPageProps {
  project: ProjectDTO | null;
}

const DEFAULT_FIGHTERS: RunModelSpec[] = [
  { provider: 'openai', model: 'gpt-4o' },
  { provider: 'anthropic', model: 'claude-3-5-sonnet' },
  { provider: 'gemini', model: 'gemini-2.5-pro' },
];

export function ArenaRunPage({ project }: ArenaRunPageProps) {
  const qc = useQueryClient();
  const { pushLog } = useAppStore();

  // Launch form state
  const [promptId, setPromptId] = useState('');
  const [promptVersion, setPromptVersion] = useState<number>(1);
  const [datasetId, setDatasetId] = useState('');
  const [selectedModels, setSelectedModels] = useState<RunModelSpec[]>(DEFAULT_FIGHTERS);
  const [repeatCount, setRepeatCount] = useState<number>(1);
  const [selectedEvalIds, setSelectedEvalIds] = useState<string[]>([]);
  const [launchError, setLaunchError] = useState<string | null>(null);

  // Active run & live streaming state
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  activeRunIdRef.current = activeRunId;
  const [liveResults, setLiveResults] = useState<ResultDTO[]>([]);
  const [liveProgress, setLiveProgress] = useState<{ completed: number; total: number } | null>(
    null,
  );
  const [filterModel, setFilterModel] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PASS' | 'FAIL'>('ALL');
  const [groupedMode, setGroupedMode] = useState<boolean>(false);
  const [expandedResultId, setExpandedResultId] = useState<string | null>(null);

  // New Rule Evaluator modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState<EvaluatorType>('contains');
  const [ruleParam, setRuleParam] = useState('');
  const [ruleThreshold, setRuleThreshold] = useState('0.8');

  const promptsQuery = useQuery({
    queryKey: ['prompts', project?.id],
    queryFn: () => api.prompts.list(project!.id),
    enabled: Boolean(project),
  });

  const datasetsQuery = useQuery({
    queryKey: ['datasets', project?.id],
    queryFn: () => api.datasets.list(project!.id),
    enabled: Boolean(project),
  });

  const evaluatorsQuery = useQuery({
    queryKey: ['evaluators', project?.id],
    queryFn: () => api.evaluators.list(project!.id),
    enabled: Boolean(project),
  });

  const runsQuery = useQuery({
    queryKey: ['runs', project?.id],
    queryFn: () => api.runs.list(project!.id),
    enabled: Boolean(project),
  });

  const prompts = promptsQuery.data?.prompts ?? [];
  const datasets = datasetsQuery.data?.datasets ?? [];
  const evaluators = evaluatorsQuery.data?.evaluators ?? [];
  const runs = runsQuery.data?.runs ?? [];

  // Default selections on project switch
  useEffect(() => {
    if (prompts.length > 0 && !prompts.some((p) => p.id === promptId)) {
      const p = prompts[0]!;
      setPromptId(p.id);
      setPromptVersion(p.latestVersion);
    }
  }, [prompts, promptId]);

  useEffect(() => {
    if (datasets.length > 0 && !datasets.some((d) => d.id === datasetId)) {
      setDatasetId(datasets[0]!.id);
    }
  }, [datasets, datasetId]);

  useEffect(() => {
    if (evaluators.length > 0 && selectedEvalIds.length === 0) {
      setSelectedEvalIds(evaluators.filter((e) => e.enabled).map((e) => e.id));
    }
  }, [evaluators, selectedEvalIds.length]);

  useEffect(() => {
    if (runs.length > 0 && !runs.some((r) => r.id === activeRunId)) {
      setActiveRunId(runs[0]!.id);
    }
  }, [runs, activeRunId]);

  const activeRun: RunDTO | null = runs.find((r) => r.id === activeRunId) ?? null;

  const resultsQuery = useQuery({
    queryKey: ['run-results', project?.id, activeRunId],
    queryFn: () => api.runs.results(project!.id, activeRunId!, { limit: 200 }),
    enabled: Boolean(project && activeRunId),
  });

  useEffect(() => {
    if (resultsQuery.data?.results) {
      setLiveResults(resultsQuery.data.results);
    }
  }, [resultsQuery.data?.results, activeRunId]);

  useEffect(() => {
    if (activeRun) {
      setLiveProgress((prev) => {
        if (prev && activeRun.status === 'running' && prev.completed > activeRun.completedCells) {
          return prev;
        }
        return { completed: activeRun.completedCells, total: activeRun.totalCells };
      });
    }
  }, [activeRun?.id, activeRun?.completedCells, activeRun?.totalCells, activeRun?.status]);

  // Real-time persistent Socket.io streaming (never reconnects when switching/launching runs)
  useEffect(() => {
    if (!project) return;
    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const socket = io(socketUrl, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on(
      'run:cell_completed',
      (ev: { runId: string; completedCells: number; totalCells: number; result: ResultDTO }) => {
        if (ev.runId !== activeRunIdRef.current) return;
        setLiveProgress({ completed: ev.completedCells, total: ev.totalCells });
        setLiveResults((prev) => {
          const idx = prev.findIndex((r) => r.id === ev.result.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = ev.result;
            return copy;
          }
          return [...prev, ev.result];
        });
      },
    );

    socket.on('run:completed', (ev: { runId: string; status: string }) => {
      void qc.invalidateQueries({ queryKey: ['runs', project.id] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      if (ev.runId === activeRunIdRef.current) {
        void qc.invalidateQueries({ queryKey: ['run-results', project.id, ev.runId] });
      }
    });

    socket.on('run:cancelled', (ev: { runId: string }) => {
      void qc.invalidateQueries({ queryKey: ['runs', project.id] });
      if (ev.runId === activeRunIdRef.current) {
        void qc.invalidateQueries({ queryKey: ['run-results', project.id, ev.runId] });
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [project?.id, qc]);

  const launchMutation = useMutation({
    mutationFn: () =>
      api.runs.create(project!.id, {
        promptId,
        promptVersion,
        datasetId,
        models: selectedModels,
        evaluatorIds: selectedEvalIds,
        repeatCount,
      }),
    onSuccess: ({ run }) => {
      setLaunchError(null);
      activeRunIdRef.current = run.id;
      setActiveRunId(run.id);
      setLiveResults([]);
      setLiveProgress({ completed: 0, total: run.totalCells });
      setFilterModel('ALL');
      setFilterStatus('ALL');
      qc.setQueryData<{ runs: RunDTO[] }>(['runs', project?.id], (old) => ({
        runs: [run, ...(old?.runs ?? []).filter((r) => r.id !== run.id)],
      }));
      void qc.invalidateQueries({ queryKey: ['runs', project?.id] });
      pushLog(
        'ok',
        'ARENA::LAUNCHED',
        `${run.promptSlug}@${run.promptLabel} × ${run.datasetName} (${run.totalCells} cells)`,
      );
    },
    onError: (err) => {
      setLaunchError(err instanceof ApiClientError ? err.message : 'Failed to start run');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (runId: string) => api.runs.cancel(project!.id, runId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['runs', project?.id] });
    },
  });

  const createRuleMutation = useMutation({
    mutationFn: () => {
      const config: Record<string, unknown> = {};
      if (ruleType === 'contains' || ruleType === 'not_contains') {
        config.substrings = ruleParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (ruleType === 'regex') {
        config.pattern = ruleParam.trim();
        config.flags = 'i';
      } else if (ruleType === 'max_length') {
        config.maxChars = Number(ruleParam) || 500;
      } else if (ruleType === 'json_schema') {
        config.required = ruleParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (ruleType === 'exact_match') {
        config.expected = ruleParam;
      }

      return api.evaluators.create(project!.id, {
        name: ruleName.trim(),
        type: ruleType,
        description: '',
        threshold: Number(ruleThreshold) || 0.8,
        weight: 1,
        enabled: true,
        config,
      });
    },
    onSuccess: ({ evaluator }) => {
      void qc.invalidateQueries({ queryKey: ['evaluators', project?.id] });
      setSelectedEvalIds((prev) => [...prev, evaluator.id]);
      setRuleModalOpen(false);
      setRuleName('');
      setRuleParam('');
      pushLog('ok', 'EVAL::ADDED', `Created rule evaluator "${evaluator.name}" (${evaluator.type})`);
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: (id: string) => api.evaluators.remove(project!.id, id),
    onSuccess: ({ id }) => {
      void qc.invalidateQueries({ queryKey: ['evaluators', project?.id] });
      setSelectedEvalIds((prev) => prev.filter((x) => x !== id));
    },
  });

  const feedbackMutation = useMutation({
    mutationFn: ({
      runId,
      resultId,
      feedback,
    }: {
      runId: string;
      resultId: string;
      feedback: 'up' | 'down' | null;
    }) => api.runs.feedback(project!.id, runId, resultId, feedback),
    onSuccess: ({ result, humanAgreement }) => {
      setLiveResults((prev) => prev.map((r) => (r.id === result.id ? result : r)));
      void qc.invalidateQueries({ queryKey: ['analytics', project?.id] });
      pushLog(
        'info',
        'FEEDBACK::SAVED',
        `Human vote=${result.humanFeedback ?? 'cleared'} · Judge agreement ${humanAgreement.agreementPct ?? '—'}% (${humanAgreement.totalVotes} votes)`,
      );
    },
  });

  const selectedPrompt = prompts.find((p) => p.id === promptId) ?? null;
  const selectedDataset = datasets.find((d) => d.id === datasetId) ?? null;

  // Live computed per-model fighter metrics directly from liveResults!
  const fighterCards = useMemo(() => {
    const models = activeRun?.models ?? [];
    const cards = models.map((m) => {
      const rows = liveResults.filter((r) => r.model === m.model && r.provider === m.provider);
      const avgScore = rows.length
        ? rows.reduce((s, r) => s + r.avgScore, 0) / rows.length
        : 0;
      const passRate = rows.length
        ? rows.filter((r) => r.passed).length / rows.length
        : 0;
      const avgLatency = rows.length
        ? Math.round(rows.reduce((s, r) => s + r.latencyMs, 0) / rows.length)
        : 0;
      const totalCost = rows.reduce((s, r) => s + r.costUsd, 0);
      const pricing = MODEL_PRICING.find((p) => p.model === m.model);
      return {
        ...m,
        displayName: pricing?.displayName ?? m.model,
        accentColor: pricing?.accentColor ?? '#19F0FF',
        completed: rows.length,
        avgScore,
        passRate,
        avgLatency,
        totalCost,
        latestOutput: rows[rows.length - 1]?.output ?? '',
        latestCase: rows[rows.length - 1]?.testCaseName ?? '',
      };
    });
    const bestScore = Math.max(0, ...cards.map((c) => c.avgScore));
    return cards.map((c) => ({
      ...c,
      isLeader: c.completed > 0 && c.avgScore === bestScore && cards.length > 1,
    }));
  }, [activeRun, liveResults]);

  const filteredResults = useMemo(() => {
    return liveResults.filter((r) => {
      if (filterModel !== 'ALL' && r.model !== filterModel) return false;
      if (filterStatus === 'PASS' && !r.passed) return false;
      if (filterStatus === 'FAIL' && r.passed) return false;
      return true;
    });
  }, [liveResults, filterModel, filterStatus]);

  const groupedResults = useMemo(() => {
    const map = new Map<string, ResultDTO[]>();
    for (const item of filteredResults) {
      const key = `${item.testCaseId}::${item.provider}::${item.model}`;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([key, items]) => {
      const scores = items.map((i) => i.avgScore);
      const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
      const variance = scores.reduce((acc, s) => acc + Math.pow(s - mean, 2), 0) / scores.length;
      const first = items[0]!;
      return {
        key,
        testCaseName: first.testCaseName,
        model: first.model,
        attempts: items.length,
        meanScore: mean,
        minScore: Math.min(...scores),
        maxScore: Math.max(...scores),
        stdDev: Math.sqrt(variance),
        passRate: items.filter((i) => i.passed).length / items.length,
        meanLatencyMs: Math.round(items.reduce((a, i) => a + i.latencyMs, 0) / items.length),
        totalCostUsd: items.reduce((a, i) => a + i.costUsd, 0),
        items: [...items].sort((a, b) => a.attempt - b.attempt),
      };
    });
  }, [filteredResults]);

  if (!project) {
    return (
      <EmptyState
        title="Select a Workspace First"
        description="Choose a project workspace to configure rule evaluators and launch multi-model arena runs."
      />
    );
  }

  if (promptsQuery.isLoading || datasetsQuery.isLoading) {
    return <TerminalBootLoader label="ARMING MULTI-MODEL ARENA PIPELINE..." />;
  }

  const toggleModel = (spec: RunModelSpec) => {
    setSelectedModels((prev) => {
      const exists = prev.some((m) => m.provider === spec.provider && m.model === spec.model);
      if (exists) {
        return prev.length > 1 ? prev.filter((m) => !(m.provider === spec.provider && m.model === spec.model)) : prev;
      }
      return [...prev, spec];
    });
  };

  const toggleEval = (id: string) => {
    setSelectedEvalIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const plannedCells = (selectedDataset?.testCaseCount ?? 0) * selectedModels.length * repeatCount;
  const pctDone =
    liveProgress && liveProgress.total > 0
      ? Math.min(100, Math.round((liveProgress.completed / liveProgress.total) * 100))
      : 0;
  const isRunning = activeRun?.status === 'running' || activeRun?.status === 'queued';

  const handleRuleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    createRuleMutation.mutate();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col gap-5"
    >
      {/* HEADER */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] tracking-[0.2em] text-[#19F0FF]">
            MULTI-MODEL EXECUTION PIPELINE // BULLMQ + SOCKET.IO LIVE STREAM
          </div>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">THE ARENA</h1>
            <StatusBadge tone="lime">{runs.length} RUNS</StatusBadge>
            {isRunning && <StatusBadge tone="cyan">● STREAMING LIVE</StatusBadge>}
          </div>
        </div>
      </div>

      {/* LAUNCH CONFIGURATION PANEL */}
      <GlassPanel accent="lime" className="p-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <NeonSelect
              label="Prompt"
              value={promptId}
              onChange={(e) => {
                setPromptId(e.target.value);
                const found = prompts.find((p) => p.id === e.target.value);
                if (found) setPromptVersion(found.latestVersion);
              }}
            >
              {prompts.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#0C0D15]">
                  {p.name}
                </option>
              ))}
            </NeonSelect>
          </div>

          <div className="lg:col-span-2">
            <NeonSelect
              label="Version"
              value={String(promptVersion)}
              onChange={(e) => setPromptVersion(Number(e.target.value))}
            >
              {(selectedPrompt?.versions ?? []).map((v) => (
                <option key={v.version} value={v.version} className="bg-[#0C0D15]">
                  {v.label} — {v.commitMessage.slice(0, 18)}
                </option>
              ))}
            </NeonSelect>
          </div>

          <div className="lg:col-span-3">
            <NeonSelect
              label="Dataset"
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#0C0D15]">
                  {d.name} ({d.testCaseCount} cases)
                </option>
              ))}
            </NeonSelect>
          </div>

          <div className="lg:col-span-1">
            <NeonSelect
              label="Repeat N"
              value={String(repeatCount)}
              onChange={(e) => setRepeatCount(Number(e.target.value))}
            >
              {[1, 2, 3, 5].map((n) => (
                <option key={n} value={n} className="bg-[#0C0D15]">
                  {n}×
                </option>
              ))}
            </NeonSelect>
          </div>

          <div className="flex items-end lg:col-span-3">
            <NeonButton
              variant="lime"
              size="lg"
              className="w-full"
              loading={launchMutation.isPending}
              disabled={!promptId || !datasetId || plannedCells === 0}
              onClick={() => launchMutation.mutate()}
            >
              <Play className="h-4 w-4" />
              Launch Run ({plannedCells} cells)
            </NeonButton>
          </div>
        </div>

        {/* MODEL FIGHTERS TOGGLE ROW */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3.5">
          <span className="mr-1 font-mono text-[10.5px] font-bold tracking-widest text-[#8B94AD]">
            MODELS:
          </span>
          {MODEL_PRICING.map((m) => {
            const active = selectedModels.some(
              (s) => s.provider === m.provider && s.model === m.model,
            );
            return (
              <button
                key={`${m.provider}-${m.model}`}
                type="button"
                onClick={() => toggleModel({ provider: m.provider, model: m.model })}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-all ${
                  active
                    ? 'border-[#C6FF3D]/60 bg-[#C6FF3D]/15 text-[#F4F7FF] shadow-[0_0_12px_rgba(198,255,61,0.18)]'
                    : 'border-white/10 bg-white/[0.02] text-[#7D87A0] hover:border-white/25 hover:text-white'
                }`}
              >
                <span
                  className="mr-1.5 inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: m.accentColor }}
                />
                {m.displayName}
              </button>
            );
          })}
        </div>

        {launchError && (
          <div className="mt-3 rounded-lg border border-[#FF2E88]/50 bg-[#FF2E88]/12 px-3 py-2 font-mono text-xs text-[#FF5AA3]">
            {launchError}
          </div>
        )}
      </GlassPanel>

      {/* MAIN GRID: LEFT HISTORY + RULES | RIGHT LIVE ARENA STAGE */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT RAIL */}
        <div className="flex flex-col gap-4 lg:col-span-4 xl:col-span-3">
          {/* RULE EVALUATORS */}
          <GlassPanel accent="cyan" className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-widest text-[#19F0FF]">
                <ShieldCheck className="h-3.5 w-3.5" />
                RULE EVALUATORS ({selectedEvalIds.length})
              </div>
              <button
                type="button"
                onClick={() => setRuleModalOpen(true)}
                className="flex items-center gap-1 rounded border border-[#19F0FF]/40 bg-[#19F0FF]/12 px-2 py-0.5 font-mono text-[10px] font-bold text-[#19F0FF] hover:bg-[#19F0FF]/20"
              >
                <Plus className="h-3 w-3" />
                Rule
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              {evaluators.map((ev) => {
                const checked = selectedEvalIds.includes(ev.id);
                return (
                  <div
                    key={ev.id}
                    className={`group flex items-center justify-between rounded-lg border px-2.5 py-2 font-mono text-[11px] transition-colors ${
                      checked
                        ? 'border-[#19F0FF]/40 bg-[#19F0FF]/10 text-[#F4F7FF]'
                        : 'border-white/8 bg-[#06070C]/60 text-[#7D87A0]'
                    }`}
                  >
                    <label className="flex flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEval(ev.id)}
                        className="accent-[#C6FF3D]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-bold">{ev.name}</span>
                          <span
                            className={`shrink-0 rounded px-1 py-0.2 text-[8.5px] font-bold uppercase ${
                              ev.type === 'llm_judge'
                                ? 'bg-[#C6FF3D]/20 text-[#C6FF3D]'
                                : ev.type === 'embedding_similarity'
                                  ? 'bg-[#19F0FF]/20 text-[#19F0FF]'
                                  : 'bg-white/10 text-[#9BA4BC]'
                            }`}
                          >
                            {ev.type === 'llm_judge'
                              ? 'JUDGE'
                              : ev.type === 'embedding_similarity'
                                ? 'EMBED'
                                : 'RULE'}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-[#68728C]">
                          {ev.type} · min {(ev.threshold * 100).toFixed(0)}%
                        </div>
                      </div>
                    </label>
                    <button
                      type="button"
                      onClick={() => deleteRuleMutation.mutate(ev.id)}
                      className="p-1 text-[#66708A] opacity-0 hover:text-[#FF5AA3] group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </GlassPanel>

          {/* RUN HISTORY */}
          <GlassPanel className="p-4">
            <div className="mb-3 font-mono text-[10.5px] font-bold tracking-widest text-[#8B94AD]">
              RECENT RUNS
            </div>
            {runs.length === 0 ? (
              <div className="font-mono text-[11px] text-[#68728C]">
                Launch your first multi-model run above to stream live results.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {runs.slice(0, 10).map((r) => {
                  const sel = r.id === activeRun?.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setActiveRunId(r.id)}
                      className={`rounded-lg border p-2.5 text-left font-mono transition-all ${
                        sel
                          ? 'border-[#C6FF3D]/55 bg-[#C6FF3D]/12'
                          : 'border-white/8 bg-[#06070C]/70 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#F4F7FF]">
                          {r.promptSlug}@{r.promptLabel}
                        </span>
                        <StatusBadge
                          tone={
                            r.status === 'completed'
                              ? 'lime'
                              : r.status === 'running' || r.status === 'queued'
                                ? 'cyan'
                                : r.status === 'cancelled'
                                  ? 'amber'
                                  : 'magenta'
                          }
                        >
                          {r.status}
                        </StatusBadge>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-[#8B94AD]">
                        <span>{r.datasetName}</span>
                        <span className="text-[#C6FF3D]">
                          {r.status === 'completed'
                            ? `${(r.summary.avgScore * 100).toFixed(1)}%`
                            : `${r.completedCells}/${r.totalCells}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </GlassPanel>
        </div>

        {/* RIGHT STAGE: LIVE FIGHTER VERSUS CARDS + RESULTS TABLE */}
        <div className="flex flex-col gap-4 lg:col-span-8 xl:col-span-9">
          {!activeRun ? (
            <EmptyState
              code="ARENA STANDBY // READY TO ENGAGE"
              title="No Evaluation Run Selected"
              description="Select a prompt version, dataset, and 2–3 fighter models above, then click Launch Run to stream live scores, latency, and rule diagnostics."
            />
          ) : (
            <>
              {/* LIVE PROGRESS BAR */}
              <GlassPanel accent={isRunning ? 'cyan' : 'none'} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Swords className="h-4 w-4 text-[#C6FF3D]" />
                    <span className="font-bold text-[#F4F7FF]">
                      {activeRun.promptName} ({activeRun.promptLabel}) × {activeRun.datasetName}
                    </span>
                    <StatusBadge tone={isRunning ? 'cyan' : activeRun.status === 'completed' ? 'lime' : 'amber'}>
                      {activeRun.status} · {activeRun.executionMode.toUpperCase()}
                    </StatusBadge>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-bold text-[#C6FF3D]">
                      {liveProgress?.completed ?? activeRun.completedCells} /{' '}
                      {liveProgress?.total ?? activeRun.totalCells} CELLS ({pctDone}%)
                    </span>
                    {isRunning && (
                      <NeonButton
                        variant="magenta"
                        size="sm"
                        loading={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(activeRun.id)}
                      >
                        <Square className="h-3 w-3" />
                        Cancel
                      </NeonButton>
                    )}
                  </div>
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <motion.div
                    className="h-full bg-gradient-to-r from-[#19F0FF] to-[#C6FF3D] shadow-glow-lime"
                    animate={{ width: `${pctDone}%` }}
                    transition={{ duration: 0.25 }}
                  />
                </div>
              </GlassPanel>

              {/* FIGHTER VERSUS CARDS */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {fighterCards.map((f) => (
                  <GlassPanel
                    key={`${f.provider}-${f.model}`}
                    accent={f.isLeader ? 'lime' : 'none'}
                    glow={f.isLeader}
                    className="flex flex-col gap-3 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 font-bold text-sm">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: f.accentColor }}
                          />
                          <span>{f.displayName}</span>
                        </div>
                        <div className="font-mono text-[10px] uppercase text-[#68728C]">
                          {f.provider} · {f.completed} cells
                        </div>
                      </div>
                      {f.isLeader && (
                        <StatusBadge tone="lime">
                          <Crown className="h-3 w-3" />
                          LEADER
                        </StatusBadge>
                      )}
                    </div>

                    {/* Score bar */}
                    <div className="font-mono text-[11px]">
                      <div className="mb-1 flex justify-between">
                        <span className="text-[#8B94AD]">AVG SCORE</span>
                        <span className="font-bold text-[#C6FF3D]">
                          {(f.avgScore * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.round(f.avgScore * 100)}%`,
                            backgroundColor: f.accentColor,
                          }}
                        />
                      </div>
                    </div>

                    {/* Latency Race-Track & Cost */}
                    <div className="font-mono text-[10.5px]">
                      <div className="mb-1 flex justify-between">
                        <span className="text-[#8B94AD]">LATENCY RACE-TRACK</span>
                        <span className="font-bold text-[#19F0FF]">{f.avgLatency}ms</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(8, Math.round((f.avgLatency / 900) * 100)))}%`,
                            backgroundColor: f.avgLatency < 420 ? '#C6FF3D' : f.avgLatency < 620 ? '#19F0FF' : '#FFB020',
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-[#06070C]/80 p-2 text-center font-mono text-[10.5px]">
                      <div>
                        <div className="text-[9px] text-[#68728C]">PASS</div>
                        <div className="font-bold text-[#C6FF3D]">
                          {(f.passRate * 100).toFixed(0)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#68728C]">LATENCY</div>
                        <div className="font-bold text-[#19F0FF]">{f.avgLatency}ms</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[#68728C]">COST</div>
                        <div className="font-bold text-[#FFB020]">${f.totalCost.toFixed(4)}</div>
                      </div>
                    </div>

                    {/* Latest streamed output preview */}
                    <div className="min-h-[76px] rounded-lg border border-white/8 bg-[#05060B] p-2.5 font-mono text-[10.5px] text-[#C8D2E8]">
                      <div className="mb-1 text-[9.5px] text-[#68728C]">
                        {f.latestCase ? `LATEST: ${f.latestCase}` : 'WAITING FOR STREAM...'}
                      </div>
                      <div className="line-clamp-3 whitespace-pre-wrap">
                        {f.latestOutput || 'Queued for worker execution...'}
                      </div>
                    </div>
                  </GlassPanel>
                ))}
              </div>

              {/* FINAL MATCH LEADERBOARD BANNER */}
              {activeRun.status === 'completed' && fighterCards.length > 0 && (() => {
                const ranked = [...fighterCards].sort((a, b) => b.avgScore - a.avgScore);
                const winner = ranked[0]!;
                const bestValue = [...fighterCards].sort(
                  (a, b) => a.totalCost / Math.max(0.01, a.avgScore) - b.totalCost / Math.max(0.01, b.avgScore),
                )[0]!;
                return (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C6FF3D]/55 bg-gradient-to-r from-[#C6FF3D]/15 via-[#0E101E]/95 to-[#19F0FF]/12 px-4 py-3 font-mono text-xs shadow-glow-lime"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <StatusBadge tone="lime">
                        <Crown className="h-3 w-3" /> MATCH WINNER
                      </StatusBadge>
                      <span className="font-bold text-white">
                        #1 {winner.displayName}{' '}
                        <span className="text-[#C6FF3D]">{(winner.avgScore * 100).toFixed(1)}%</span>
                      </span>
                      <span className="text-[#8B94AD]">
                        | BEST VALUE: <strong className="text-[#19F0FF]">{bestValue.displayName}</strong> ($
                        {bestValue.totalCost.toFixed(4)})
                      </span>
                    </div>
                    <span className="font-bold text-[#C6FF3D]">
                      TOTAL COST ${activeRun.summary.totalCostUsd.toFixed(5)} · P95{' '}
                      {activeRun.summary.p95LatencyMs}ms
                    </span>
                  </motion.div>
                );
              })()}

              {/* FILTERABLE RESULTS STREAM TABLE */}
              <GlassPanel className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                  <div className="font-mono text-xs font-bold tracking-wider text-[#949FB8]">
                    CELL RESULTS ({filteredResults.length})
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setGroupedMode((v) => !v)}
                      className={`rounded border px-2.5 py-1 font-bold ${
                        groupedMode
                          ? 'border-[#19F0FF]/60 bg-[#19F0FF]/18 text-[#19F0FF]'
                          : 'border-white/12 text-[#8B94AD] hover:text-white'
                      }`}
                    >
                      {groupedMode ? 'Grouped (Avg ± σ)' : `Group Repeats (${activeRun.repeatCount}×)`}
                    </button>
                    {(['ALL', 'PASS', 'FAIL'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setFilterStatus(st)}
                        className={`rounded border px-2 py-1 ${
                          filterStatus === st
                            ? 'border-[#C6FF3D]/55 bg-[#C6FF3D]/15 text-[#C6FF3D]'
                            : 'border-white/10 text-[#8B94AD]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                    <select
                      value={filterModel}
                      onChange={(e) => setFilterModel(e.target.value)}
                      className="rounded border border-white/12 bg-[#06070C] px-2 py-1 text-[11px] text-white"
                    >
                      <option value="ALL">All Models</option>
                      {activeRun.models.map((m) => (
                        <option key={m.model} value={m.model}>
                          {m.model}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="max-h-[420px] overflow-y-auto">
                  <table className="w-full border-collapse text-left font-mono text-xs">
                    <thead className="sticky top-0 bg-[#080910]">
                      <tr className="border-b border-white/10 text-[10px] tracking-widest text-[#68728C]">
                        <th className="px-4 py-2.5">TEST CASE</th>
                        <th className="px-3 py-2.5">MODEL</th>
                        <th className="px-3 py-2.5">SCORE</th>
                        <th className="px-3 py-2.5">LATENCY</th>
                        <th className="px-3 py-2.5">COST</th>
                        <th className="px-3 py-2.5">STATUS</th>
                        <th className="px-3 py-2.5 text-right">HUMAN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupedMode
                        ? groupedResults.map((grp) => (
                            <tr
                              key={grp.key}
                              className="border-b border-white/5 align-top transition-colors hover:bg-white/[0.025]"
                            >
                              <td className="px-4 py-2.5">
                                <div className="font-bold text-[#F4F7FF]">{grp.testCaseName}</div>
                                <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-[#8B94AD]">
                                  {grp.items.map((it) => (
                                    <span
                                      key={it.id}
                                      className={`rounded border px-1.5 py-0.5 ${
                                        it.passed
                                          ? 'border-[#C6FF3D]/35 text-[#C6FF3D]'
                                          : 'border-[#FF2E88]/40 text-[#FF5AA3]'
                                      }`}
                                    >
                                      #{it.attempt}: {(it.avgScore * 100).toFixed(0)}%
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-[#19F0FF]">
                                {grp.model} ({grp.attempts}×)
                              </td>
                              <td className="px-3 py-2.5 font-bold">
                                <div className="text-[#C6FF3D]">
                                  {(grp.meanScore * 100).toFixed(1)}%
                                </div>
                                <div className="text-[10px] font-normal text-[#8B94AD]">
                                  ±{(grp.stdDev * 100).toFixed(1)}% ({(grp.minScore * 100).toFixed(0)}–
                                  {(grp.maxScore * 100).toFixed(0)}%)
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-[#9BA4BC]">{grp.meanLatencyMs}ms avg</td>
                              <td className="px-3 py-2.5 text-[#FFB020]">
                                ${grp.totalCostUsd.toFixed(5)}
                              </td>
                              <td className="px-3 py-2.5">
                                <StatusBadge tone={grp.passRate >= 0.8 ? 'lime' : 'amber'}>
                                  {(grp.passRate * 100).toFixed(0)}% PASS
                                </StatusBadge>
                              </td>
                              <td className="px-3 py-2.5 text-right text-[#68728C]">—</td>
                            </tr>
                          ))
                        : filteredResults.map((res) => {
                        const expanded = expandedResultId === res.id;
                        const scoreList = Object.values(res.scores ?? {});
                        return (
                          <tr
                            key={res.id}
                            onClick={() => setExpandedResultId(expanded ? null : res.id)}
                            className="cursor-pointer border-b border-white/5 align-top transition-colors hover:bg-white/[0.025]"
                          >
                            <td className="px-4 py-2.5">
                              <div className="font-bold text-[#F4F7FF]">{res.testCaseName}</div>
                              {expanded && (
                                <div className="mt-2.5 flex flex-col gap-2">
                                  <pre className="max-w-xl overflow-x-auto rounded border border-white/10 bg-[#05060B] p-2.5 text-[11px] text-[#DCE4F7] whitespace-pre-wrap">
                                    {res.error ? `ERROR: ${res.error}` : res.output}
                                  </pre>
                                  <div className="flex flex-col gap-1">
                                    {scoreList.map((sc) => (
                                      <div
                                        key={sc.evaluatorId}
                                        className="flex items-start gap-2 text-[10.5px]"
                                      >
                                        <span
                                          className={
                                            sc.passed ? 'text-[#C6FF3D]' : 'text-[#FF5AA3]'
                                          }
                                        >
                                          {sc.passed ? '✓' : '✗'} {sc.evaluatorName} (
                                          {(sc.score * 100).toFixed(0)}%)
                                        </span>
                                        <span className="text-[#8B94AD]">— {sc.reasoning}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-[#19F0FF]">
                              {res.model}
                              {res.attempt > 1 ? ` #${res.attempt}` : ''}
                            </td>
                            <td className="px-3 py-2.5 font-bold">
                              <span
                                className={
                                  res.avgScore >= 0.85
                                    ? 'text-[#C6FF3D]'
                                    : res.avgScore >= 0.65
                                      ? 'text-[#FFB020]'
                                      : 'text-[#FF5AA3]'
                                }
                              >
                                {(res.avgScore * 100).toFixed(0)}%
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-[#9BA4BC]">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {res.latencyMs}ms
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-[#FFB020]">
                              <span className="inline-flex items-center gap-1">
                                <Coins className="h-3 w-3" />${res.costUsd.toFixed(5)}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              {res.passed ? (
                                <StatusBadge tone="lime">
                                  <CheckCircle2 className="h-3 w-3" />
                                  PASS
                                </StatusBadge>
                              ) : (
                                <StatusBadge tone="magenta">
                                  <XCircle className="h-3 w-3" />
                                  FAIL
                                </StatusBadge>
                              )}
                            </td>
                            <td
                              className="px-3 py-2.5 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  title="Thumbs up (output good)"
                                  onClick={() =>
                                    feedbackMutation.mutate({
                                      runId: res.runId,
                                      resultId: res.id,
                                      feedback: res.humanFeedback === 'up' ? null : 'up',
                                    })
                                  }
                                  className={`rounded border p-1 transition-colors ${
                                    res.humanFeedback === 'up'
                                      ? 'border-[#C6FF3D] bg-[#C6FF3D]/20 text-[#C6FF3D]'
                                      : 'border-white/10 text-[#68728C] hover:border-[#C6FF3D]/50 hover:text-[#C6FF3D]'
                                  }`}
                                >
                                  <ThumbsUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Thumbs down (output bad)"
                                  onClick={() =>
                                    feedbackMutation.mutate({
                                      runId: res.runId,
                                      resultId: res.id,
                                      feedback: res.humanFeedback === 'down' ? null : 'down',
                                    })
                                  }
                                  className={`rounded border p-1 transition-colors ${
                                    res.humanFeedback === 'down'
                                      ? 'border-[#FF2E88] bg-[#FF2E88]/20 text-[#FF5AA3]'
                                      : 'border-white/10 text-[#68728C] hover:border-[#FF2E88]/50 hover:text-[#FF5AA3]'
                                  }`}
                                >
                                  <ThumbsDown className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </GlassPanel>
            </>
          )}
        </div>
      </div>

      {/* ADD RULE EVALUATOR MODAL */}
      <AnimatePresence>
        {ruleModalOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#05060B]/80 px-4 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRuleModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-[#19F0FF]/50 bg-[#0D0F1A]/95 p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-lg font-bold">Add Rule-Based Evaluator</h2>
                <button
                  type="button"
                  onClick={() => setRuleModalOpen(false)}
                  className="rounded border border-white/10 p-1 text-[#8B94AD]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleRuleSubmit} className="flex flex-col gap-3.5">
                <NeonInput
                  label="Evaluator Name"
                  placeholder="e.g. Must Cite Policy Section"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  required
                />
                <NeonSelect
                  label="Rule Type"
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as EvaluatorType)}
                >
                  <option value="contains" className="bg-[#0C0D15]">contains (required substrings)</option>
                  <option value="not_contains" className="bg-[#0C0D15]">not_contains (forbidden strings)</option>
                  <option value="regex" className="bg-[#0C0D15]">regex (pattern match)</option>
                  <option value="valid_json" className="bg-[#0C0D15]">valid_json (strict JSON parse)</option>
                  <option value="json_schema" className="bg-[#0C0D15]">json_schema (required JSON keys)</option>
                  <option value="max_length" className="bg-[#0C0D15]">max_length (max character count)</option>
                  <option value="exact_match" className="bg-[#0C0D15]">exact_match (vs expectedOutput)</option>
                </NeonSelect>

                {ruleType !== 'valid_json' && (
                  <NeonInput
                    label={
                      ruleType === 'max_length'
                        ? 'Max Characters'
                        : ruleType === 'regex'
                          ? 'Regex Pattern'
                          : ruleType === 'json_schema'
                            ? 'Required JSON Keys (comma-separated)'
                            : ruleType === 'exact_match'
                              ? 'Expected Override (leave blank to use test case expectedOutput)'
                              : 'Substrings (comma-separated)'
                    }
                    placeholder={
                      ruleType === 'max_length'
                        ? '500'
                        : ruleType === 'regex'
                          ? '§\\d+\\.\\d+'
                          : 'decision, citation, reply'
                    }
                    value={ruleParam}
                    onChange={(e) => setRuleParam(e.target.value)}
                  />
                )}

                <NeonInput
                  label="Pass Threshold (0.0 – 1.0)"
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={ruleThreshold}
                  onChange={(e) => setRuleThreshold(e.target.value)}
                />

                <div className="mt-2 flex justify-end gap-2">
                  <NeonButton type="button" variant="ghost" onClick={() => setRuleModalOpen(false)}>
                    Cancel
                  </NeonButton>
                  <NeonButton type="submit" variant="lime" loading={createRuleMutation.isPending}>
                    Save Rule
                  </NeonButton>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
