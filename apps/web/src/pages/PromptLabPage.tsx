import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Clock,
  Coins,
  Cpu,
  GitBranch,
  GitCommitHorizontal,
  GitCompare,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractVariables,
  interpolateTemplate,
  MODEL_PRICING,
  type PlaygroundResultDTO,
  type ProjectDTO,
  type PromptDTO,
  type ProviderId,
} from '@promptlab/shared';
import { api, ApiClientError } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonButton } from '../components/ui/NeonButton';
import { NeonInput, NeonSelect, NeonTextarea } from '../components/ui/NeonInput';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, TerminalBootLoader } from '../components/ui/TerminalSkeleton';
import { PromptDiffViewer } from '../components/prompts/PromptDiffViewer';
import { PromptTimelineGraph } from '../components/prompts/PromptTimelineGraph';

interface PromptLabPageProps {
  project: ProjectDTO | null;
}

type WorkbenchTab = 'editor' | 'diff' | 'playground';

export function PromptLabPage({ project }: PromptLabPageProps) {
  const qc = useQueryClient();
  const { pushLog } = useAppStore();

  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);
  const [selectedVersionNum, setSelectedVersionNum] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('editor');
  const [createOpen, setCreateOpen] = useState(false);

  // Create Prompt form
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newSys, setNewSys] = useState('You are a precise, policy-grounded AI assistant.');
  const [newTpl, setNewTpl] = useState('Analyze the input:\n{{article}}\n\nReturn concise JSON.');

  // Draft editor state (for committing a new immutable version)
  const [draftSys, setDraftSys] = useState('');
  const [draftTpl, setDraftTpl] = useState('');
  const [draftProvider, setDraftProvider] = useState<ProviderId>('openai');
  const [draftModel, setDraftModel] = useState('gpt-4o');
  const [draftTemp, setDraftTemp] = useState('0.2');
  const [draftMaxTokens, setDraftMaxTokens] = useState('512');
  const [commitMsg, setCommitMsg] = useState('');
  const [commitError, setCommitError] = useState<string | null>(null);

  // Diff selector
  const [diffLeftVer, setDiffLeftVer] = useState<number>(1);
  const [diffRightVer, setDiffRightVer] = useState<number>(2);

  // Playground state
  const [playVars, setPlayVars] = useState<Record<string, string>>({});
  const [playProvider, setPlayProvider] = useState<ProviderId>('anthropic');
  const [playModel, setPlayModel] = useState('claude-3-5-sonnet');
  const [playResult, setPlayResult] = useState<PlaygroundResultDTO | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);

  const promptsQuery = useQuery({
    queryKey: ['prompts', project?.id],
    queryFn: () => api.prompts.list(project!.id),
    enabled: Boolean(project),
  });

  const providersQuery = useQuery({
    queryKey: ['providers'],
    queryFn: api.providers.list,
  });

  const analyticsQuery = useQuery({
    queryKey: ['analytics', project?.id],
    queryFn: () => api.analytics.get(project!.id),
    enabled: Boolean(project),
  });

  const prompts = promptsQuery.data?.prompts ?? [];
  const providers = providersQuery.data?.providers ?? [];

  const activePrompt: PromptDTO | null =
    prompts.find((p) => p.id === selectedPromptId) ?? prompts[0] ?? null;

  useEffect(() => {
    if (activePrompt) {
      setSelectedPromptId(activePrompt.id);
      const latest = activePrompt.versions[activePrompt.versions.length - 1];
      if (latest) {
        setSelectedVersionNum(latest.version);
        setDiffRightVer(latest.version);
        setDiffLeftVer(Math.max(1, latest.version - 1));
      }
    }
  }, [activePrompt?.id]);

  const activeVersion = useMemo(() => {
    if (!activePrompt) return null;
    return (
      activePrompt.versions.find((v) => v.version === selectedVersionNum) ??
      activePrompt.versions[activePrompt.versions.length - 1] ??
      null
    );
  }, [activePrompt, selectedVersionNum]);

  useEffect(() => {
    if (!activeVersion) return;
    setDraftSys(activeVersion.systemPrompt);
    setDraftTpl(activeVersion.template);
    setDraftProvider(activeVersion.modelConfig.provider);
    setDraftModel(activeVersion.modelConfig.model);
    setDraftTemp(String(activeVersion.modelConfig.temperature));
    setDraftMaxTokens(String(activeVersion.modelConfig.maxTokens));
    setPlayProvider(activeVersion.modelConfig.provider);
    setPlayModel(activeVersion.modelConfig.model);
    setCommitError(null);
    setPlayResult(null);
    setPlayError(null);
  }, [activePrompt?.id, activeVersion?.version]);

  const liveVariables = useMemo(() => extractVariables(draftSys, draftTpl), [draftSys, draftTpl]);

  const playInterpolationCheck = useMemo(() => {
    const s = interpolateTemplate(draftSys, playVars);
    const u = interpolateTemplate(draftTpl, playVars);
    return {
      missing: Array.from(new Set([...s.missingVariables, ...u.missingVariables])),
      renderedPreview: u.rendered,
    };
  }, [draftSys, draftTpl, playVars]);

  const createPromptMutation = useMutation({
    mutationFn: () =>
      api.prompts.create(project!.id, {
        name: newName.trim(),
        description: newDesc.trim(),
        systemPrompt: newSys,
        template: newTpl,
        modelConfig: { provider: 'openai', model: 'gpt-4o', temperature: 0.2, maxTokens: 512 },
        commitMessage: 'Initial v1 prompt template',
      }),
    onSuccess: ({ prompt }) => {
      void qc.invalidateQueries({ queryKey: ['prompts', project?.id] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setSelectedPromptId(prompt.id);
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      pushLog('ok', 'PROMPT::CREATED', `Created "${prompt.slug}" at v1`);
    },
  });

  const commitVersionMutation = useMutation({
    mutationFn: () =>
      api.prompts.commitVersion(project!.id, activePrompt!.id, {
        systemPrompt: draftSys,
        template: draftTpl,
        modelConfig: {
          provider: draftProvider,
          model: draftModel,
          temperature: Number(draftTemp),
          maxTokens: Number(draftMaxTokens),
        },
        commitMessage: commitMsg.trim(),
      }),
    onSuccess: ({ prompt }) => {
      void qc.invalidateQueries({ queryKey: ['prompts', project?.id] });
      setSelectedVersionNum(prompt.latestVersion);
      setDiffLeftVer(Math.max(1, prompt.latestVersion - 1));
      setDiffRightVer(prompt.latestVersion);
      setCommitMsg('');
      setCommitError(null);
      pushLog(
        'ok',
        'PROMPT::COMMIT',
        `Committed ${prompt.slug}@v${prompt.latestVersion} (${draftModel})`,
      );
    },
    onError: (err) => {
      setCommitError(err instanceof ApiClientError ? err.message : 'Failed to commit version');
    },
  });

  const deletePromptMutation = useMutation({
    mutationFn: (promptId: string) => api.prompts.remove(project!.id, promptId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['prompts', project?.id] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setSelectedPromptId(null);
      pushLog('warn', 'PROMPT::DELETED', 'Removed prompt and version history');
    },
  });

  const playgroundMutation = useMutation({
    mutationFn: () =>
      api.prompts.playground(project!.id, activePrompt!.id, {
        version: activeVersion?.version,
        systemPrompt: draftSys,
        template: draftTpl,
        variables: playVars,
        provider: playProvider,
        model: playModel,
        temperature: Number(draftTemp),
        maxTokens: Number(draftMaxTokens),
      }),
    onSuccess: ({ result }) => {
      setPlayResult(result);
      setPlayError(null);
      pushLog(
        'ok',
        'PLAYGROUND::DONE',
        `${result.model} (${result.usedMock ? 'MOCK' : 'LIVE'}) · ${result.latencyMs}ms · $${result.costUsd.toFixed(5)}`,
      );
    },
    onError: (err) => {
      setPlayError(err instanceof ApiClientError ? err.message : 'Playground execution failed');
    },
  });

  if (!project) {
    return (
      <EmptyState
        title="Select or Create a Workspace First"
        description="Prompts belong to a workspace. Create a project in the Projects tab to start version-controlling prompts."
      />
    );
  }

  if (promptsQuery.isLoading) {
    return <TerminalBootLoader label="LOADING PROMPT REPOSITORY..." />;
  }

  const modelsForDraftProvider = MODEL_PRICING.filter((m) => m.provider === draftProvider);
  const modelsForPlayProvider = MODEL_PRICING.filter((m) => m.provider === playProvider);
  const selectedPlayProviderStatus = providers.find((p) => p.provider === playProvider);

  const handleCommit = (e: FormEvent) => {
    e.preventDefault();
    if (!commitMsg.trim()) {
      setCommitError('Enter a commit message describing what changed in this version.');
      return;
    }
    commitVersionMutation.mutate();
  };

  const loadSampleVariables = () => {
    const filled: Record<string, string> = {};
    for (const v of liveVariables) {
      if (v.includes('policy')) {
        filled[v] =
          'Refund Policy §4.2: Full refunds allowed within 30 days of delivery. Digital goods are final sale.';
      } else if (v.includes('ticket') || v.includes('article')) {
        filled[v] =
          'Order #9841 delivered 11 days ago — headphones mic stopped working, requesting a full refund.';
      } else if (v.includes('schema')) {
        filled[v] = 'orders(id, created_at, amount_usd, status)';
      } else if (v.includes('question')) {
        filled[v] = 'Show daily order count and revenue over the past 30 days.';
      } else {
        filled[v] = `Sample value for ${v}`;
      }
    }
    setPlayVars(filled);
  };

  const leftDiffObj =
    activePrompt?.versions.find((v) => v.version === diffLeftVer) ?? activePrompt?.versions[0];
  const rightDiffObj =
    activePrompt?.versions.find((v) => v.version === diffRightVer) ??
    activePrompt?.versions[activePrompt.versions.length - 1];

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
            IMMUTABLE VERSION CONTROL // {project.slug}
          </div>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">PROMPT LAB</h1>
            <StatusBadge tone="lime">{prompts.length} PROMPTS</StatusBadge>
          </div>
        </div>

        <NeonButton variant="lime" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Prompt
        </NeonButton>
      </div>

      {prompts.length === 0 ? (
        <EmptyState
          title="No Prompts in This Workspace"
          description="Create your first version-controlled prompt with {{variables}}, commit immutable revisions, and test it across GPT-4o, Claude, Gemini, or Mock."
          actionLabel="Create First Prompt"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT RAIL: PROMPTS & IMMUTABLE VERSIONS */}
          <div className="flex flex-col gap-4 lg:col-span-4 xl:col-span-3">
            <GlassPanel className="p-3.5">
              <div className="mb-2.5 flex items-center justify-between font-mono text-[10.5px] font-bold tracking-widest text-[#8B94AD]">
                <span>PROMPTS</span>
                <span>{prompts.length}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {prompts.map((p) => {
                  const selected = p.id === activePrompt?.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setSelectedPromptId(p.id)}
                      className={`group flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 transition-all ${
                        selected
                          ? 'border-[#C6FF3D]/45 bg-[#C6FF3D]/12 text-[#F4F7FF]'
                          : 'border-white/8 bg-white/[0.02] text-[#9BA4BC] hover:border-white/20 hover:text-white'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-mono text-xs font-bold">{p.name}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#66708A]">
                          v{p.latestVersion} · {p.versions.length} commit
                          {p.versions.length === 1 ? '' : 's'}
                        </div>
                      </div>
                      <button
                        type="button"
                        title="Delete prompt"
                        onClick={(e) => {
                          e.stopPropagation();
                          deletePromptMutation.mutate(p.id);
                        }}
                        className="rounded p-1 text-[#66708A] opacity-0 transition-opacity hover:text-[#FF5AA3] group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </GlassPanel>

            {activePrompt && (
              <GlassPanel accent="cyan" className="p-3.5">
                <div className="mb-2.5 flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-widest text-[#19F0FF]">
                  <GitBranch className="h-3.5 w-3.5" />
                  IMMUTABLE HISTORY
                </div>
                <div className="flex flex-col gap-2">
                  {[...activePrompt.versions].reverse().map((v) => {
                    const isSel = v.version === activeVersion?.version;
                    return (
                      <button
                        key={v.version}
                        type="button"
                        onClick={() => setSelectedVersionNum(v.version)}
                        className={`rounded-lg border p-2.5 text-left font-mono transition-all ${
                          isSel
                            ? 'border-[#19F0FF]/55 bg-[#19F0FF]/12'
                            : 'border-white/8 bg-[#06070C]/70 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-bold ${isSel ? 'text-[#19F0FF]' : 'text-[#F4F7FF]'}`}
                          >
                            {v.label}
                          </span>
                          <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9.5px] text-[#8B94AD]">
                            {v.modelConfig.model}
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-2 text-[10.5px] text-[#B8C1D6]">
                          {v.commitMessage}
                        </div>
                        <div className="mt-1 text-[9.5px] text-[#66708A]">
                          {v.authorName} · {new Date(v.createdAt).toLocaleDateString()}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </GlassPanel>
            )}
          </div>

          {/* RIGHT WORKBENCH */}
          {activePrompt && activeVersion && (
            <div className="flex flex-col gap-4 lg:col-span-8 xl:col-span-9">
              {/* HORIZONTAL GIT-GRAPH PROMPT TIMELINE */}
              <PromptTimelineGraph
                promptSlug={activePrompt.slug}
                versions={activePrompt.versions}
                scoreTrend={analyticsQuery.data?.analytics.scoreTrend ?? []}
                selectedA={diffLeftVer}
                selectedB={diffRightVer}
                onSelectNode={(ver) => {
                  if (ver !== diffRightVer) {
                    setDiffLeftVer(diffRightVer);
                    setDiffRightVer(ver);
                    setSelectedVersionNum(ver);
                    setActiveTab('diff');
                  }
                }}
              />

              {/* TAB BAR */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex rounded-lg border border-white/12 bg-[#0A0B13]/90 p-1 font-mono text-xs">
                  {(
                    [
                      ['editor', 'Editor & Commit', GitCommitHorizontal],
                      ['diff', 'Version Diff', GitCompare],
                      ['playground', 'Live Playground', Play],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveTab(id)}
                      className={`flex items-center gap-2 rounded-md px-3.5 py-2 font-bold uppercase tracking-wider transition-all ${
                        activeTab === id
                          ? 'bg-[#C6FF3D] text-[#07070B]'
                          : 'text-[#8B94AD] hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                  <span className="text-[#66708A]">VARS:</span>
                  {liveVariables.length === 0 ? (
                    <span className="text-[#58627C]">none</span>
                  ) : (
                    liveVariables.map((v) => (
                      <span
                        key={v}
                        className="rounded border border-[#19F0FF]/45 bg-[#19F0FF]/12 px-2 py-0.5 font-bold text-[#19F0FF]"
                      >
                        {`{{${v}}}`}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* TAB 1: EDITOR & IMMUTABLE COMMIT */}
              {activeTab === 'editor' && (
                <GlassPanel className="p-5">
                  <form onSubmit={handleCommit} className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                      <div>
                        <span className="font-mono text-xs font-bold text-[#F4F7FF]">
                          {activePrompt.name}
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-[#8B94AD]">
                          editing from {activeVersion.label} → will commit as{' '}
                          <strong className="text-[#C6FF3D]">v{activePrompt.latestVersion + 1}</strong>
                        </span>
                      </div>
                      <StatusBadge tone="cyan">IMMUTABLE SNAPSHOT</StatusBadge>
                    </div>

                    <NeonTextarea
                      label="System Prompt"
                      rows={3}
                      value={draftSys}
                      onChange={(e) => setDraftSys(e.target.value)}
                      placeholder="Set assistant persona, strict JSON rules, safety guardrails..."
                    />

                    <NeonTextarea
                      label="User Prompt Template (use {{variable}} placeholders)"
                      rows={7}
                      value={draftTpl}
                      onChange={(e) => setDraftTpl(e.target.value)}
                      required
                      placeholder="Summarize {{article}} according to {{refund_policy}}..."
                    />

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <NeonSelect
                        label="Default Provider"
                        value={draftProvider}
                        onChange={(e) => {
                          const prov = e.target.value as ProviderId;
                          setDraftProvider(prov);
                          const firstModel = MODEL_PRICING.find((m) => m.provider === prov);
                          if (firstModel) setDraftModel(firstModel.model);
                        }}
                      >
                        <option value="openai" className="bg-[#0C0D15]">openai</option>
                        <option value="anthropic" className="bg-[#0C0D15]">anthropic</option>
                        <option value="gemini" className="bg-[#0C0D15]">gemini</option>
                        <option value="mock" className="bg-[#0C0D15]">mock</option>
                      </NeonSelect>

                      <NeonSelect
                        label="Default Model"
                        value={draftModel}
                        onChange={(e) => setDraftModel(e.target.value)}
                      >
                        {modelsForDraftProvider.map((m) => (
                          <option key={m.model} value={m.model} className="bg-[#0C0D15]">
                            {m.displayName}
                          </option>
                        ))}
                      </NeonSelect>

                      <NeonInput
                        label="Temperature"
                        type="number"
                        step="0.05"
                        min="0"
                        max="2"
                        value={draftTemp}
                        onChange={(e) => setDraftTemp(e.target.value)}
                      />

                      <NeonInput
                        label="Max Tokens"
                        type="number"
                        step="64"
                        min="16"
                        max="16384"
                        value={draftMaxTokens}
                        onChange={(e) => setDraftMaxTokens(e.target.value)}
                      />
                    </div>

                    <div className="flex flex-col gap-3 rounded-lg border border-[#C6FF3D]/25 bg-[#06070C]/80 p-3.5 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <NeonInput
                          label={`Commit Message (creates immutable v${activePrompt.latestVersion + 1})`}
                          placeholder="e.g. Enforce raw JSON schema + add policy citation rule"
                          value={commitMsg}
                          onChange={(e) => setCommitMsg(e.target.value)}
                        />
                      </div>
                      <NeonButton
                        type="submit"
                        variant="lime"
                        loading={commitVersionMutation.isPending}
                      >
                        <GitCommitHorizontal className="h-4 w-4" />
                        Commit v{activePrompt.latestVersion + 1}
                      </NeonButton>
                    </div>

                    {commitError && (
                      <div className="rounded-lg border border-[#FF2E88]/50 bg-[#FF2E88]/12 px-3 py-2 font-mono text-xs text-[#FF5AA3]">
                        {commitError}
                      </div>
                    )}
                  </form>
                </GlassPanel>
              )}

              {/* TAB 2: VERSION DIFF */}
              {activeTab === 'diff' && (
                <GlassPanel className="flex flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="w-44">
                      <NeonSelect
                        label="Base Version (A)"
                        value={String(diffLeftVer)}
                        onChange={(e) => setDiffLeftVer(Number(e.target.value))}
                      >
                        {activePrompt.versions.map((v) => (
                          <option key={v.version} value={v.version} className="bg-[#0C0D15]">
                            {v.label} — {v.commitMessage.slice(0, 26)}
                          </option>
                        ))}
                      </NeonSelect>
                    </div>
                    <div className="w-44">
                      <NeonSelect
                        label="Compare Version (B)"
                        value={String(diffRightVer)}
                        onChange={(e) => setDiffRightVer(Number(e.target.value))}
                      >
                        {activePrompt.versions.map((v) => (
                          <option key={v.version} value={v.version} className="bg-[#0C0D15]">
                            {v.label} — {v.commitMessage.slice(0, 26)}
                          </option>
                        ))}
                      </NeonSelect>
                    </div>
                  </div>

                  {leftDiffObj && rightDiffObj ? (
                    <PromptDiffViewer left={leftDiffObj} right={rightDiffObj} />
                  ) : (
                    <div className="font-mono text-xs text-[#8B94AD]">
                      Commit at least two versions to inspect a diff.
                    </div>
                  )}
                </GlassPanel>
              )}

              {/* TAB 3: LIVE PLAYGROUND */}
              {activeTab === 'playground' && (
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                  <GlassPanel className="flex flex-col gap-4 p-5 xl:col-span-5">
                    <div className="flex items-center justify-between">
                      <div className="font-mono text-xs font-bold tracking-wider text-[#19F0FF]">
                        VARIABLES &amp; MODEL
                      </div>
                      {liveVariables.length > 0 && (
                        <button
                          type="button"
                          onClick={loadSampleVariables}
                          className="font-mono text-[10.5px] text-[#C6FF3D] hover:underline"
                        >
                          Fill sample values
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <NeonSelect
                        label="Provider"
                        value={playProvider}
                        onChange={(e) => {
                          const prov = e.target.value as ProviderId;
                          setPlayProvider(prov);
                          const first = MODEL_PRICING.find((m) => m.provider === prov);
                          if (first) setPlayModel(first.model);
                        }}
                      >
                        <option value="openai" className="bg-[#0C0D15]">openai</option>
                        <option value="anthropic" className="bg-[#0C0D15]">anthropic</option>
                        <option value="gemini" className="bg-[#0C0D15]">gemini</option>
                        <option value="mock" className="bg-[#0C0D15]">mock</option>
                      </NeonSelect>

                      <NeonSelect
                        label="Model"
                        value={playModel}
                        onChange={(e) => setPlayModel(e.target.value)}
                      >
                        {modelsForPlayProvider.map((m) => (
                          <option key={m.model} value={m.model} className="bg-[#0C0D15]">
                            {m.displayName}
                          </option>
                        ))}
                      </NeonSelect>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#06070C]/80 px-3 py-2 font-mono text-[10.5px]">
                      <span className="text-[#8B94AD]">ADAPTER MODE</span>
                      <StatusBadge
                        tone={selectedPlayProviderStatus?.mode === 'live' ? 'lime' : 'amber'}
                      >
                        {selectedPlayProviderStatus?.mode === 'live'
                          ? 'LIVE API KEY'
                          : 'MOCK FALLBACK'}
                      </StatusBadge>
                    </div>

                    {liveVariables.length === 0 ? (
                      <div className="rounded-lg border border-white/10 bg-[#06070C]/60 p-3 font-mono text-xs text-[#8B94AD]">
                        No {`{{variables}}`} detected in this prompt.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {liveVariables.map((v) => (
                          <NeonTextarea
                            key={v}
                            label={`{{${v}}}`}
                            rows={2}
                            value={playVars[v] ?? ''}
                            onChange={(e) =>
                              setPlayVars((prev) => ({ ...prev, [v]: e.target.value }))
                            }
                            placeholder={`Enter value for {{${v}}}...`}
                          />
                        ))}
                      </div>
                    )}

                    {playInterpolationCheck.missing.length > 0 && (
                      <div className="flex items-start gap-2 rounded-lg border border-[#FFB020]/45 bg-[#FFB020]/10 px-3 py-2 font-mono text-[11px] text-[#FFB020]">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Missing required variables:{' '}
                          {playInterpolationCheck.missing.map((m) => `{{${m}}}`).join(', ')}
                        </span>
                      </div>
                    )}

                    <NeonButton
                      variant="lime"
                      size="lg"
                      loading={playgroundMutation.isPending}
                      onClick={() => playgroundMutation.mutate()}
                    >
                      <Play className="h-4 w-4" />
                      Execute Model Call
                    </NeonButton>
                  </GlassPanel>

                  <GlassPanel accent={playResult ? 'lime' : 'none'} className="flex flex-col gap-4 p-5 xl:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono text-xs font-bold tracking-wider text-[#C6FF3D]">
                        MODEL OUTPUT TELEMETRY
                      </div>
                      {playResult && (
                        <div className="flex flex-wrap gap-2">
                          <StatusBadge tone={playResult.usedMock ? 'amber' : 'lime'}>
                            {playResult.usedMock ? 'MOCK ENGINE' : 'LIVE API'}
                          </StatusBadge>
                          <StatusBadge tone="cyan">
                            <Clock className="h-3 w-3" />
                            {playResult.latencyMs}ms
                          </StatusBadge>
                          <StatusBadge tone="lime">
                            <Coins className="h-3 w-3" />${playResult.costUsd.toFixed(5)}
                          </StatusBadge>
                          <StatusBadge tone="muted">
                            <Cpu className="h-3 w-3" />
                            {playResult.inputTokens}→{playResult.outputTokens} tok
                          </StatusBadge>
                        </div>
                      )}
                    </div>

                    {playError && (
                      <div className="rounded-lg border border-[#FF2E88]/55 bg-[#FF2E88]/12 p-3 font-mono text-xs text-[#FF5AA3]">
                        {playError}
                      </div>
                    )}

                    {playResult ? (
                      <pre className="flex-1 overflow-auto rounded-lg border border-white/10 bg-[#05060B] p-4 font-mono text-xs leading-relaxed text-[#E2EAFA] whitespace-pre-wrap">
                        {playResult.output}
                      </pre>
                    ) : (
                      <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-white/12 bg-[#06070C]/50 p-10 text-center font-mono">
                        <div className="text-xs text-[#8B94AD]">
                          Fill variables and click <strong className="text-[#C6FF3D]">Execute Model Call</strong> to inspect live output, latency, tokens, and cost.
                        </div>
                      </div>
                    )}
                  </GlassPanel>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE PROMPT MODAL */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#05060B]/80 px-4 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCreateOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-xl border border-[#C6FF3D]/45 bg-[#0D0F1A]/95 p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-lg font-bold">New Versioned Prompt</h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded border border-white/10 p-1 text-[#8B94AD] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createPromptMutation.mutate();
                }}
                className="flex flex-col gap-3.5"
              >
                <NeonInput
                  label="Prompt Name"
                  placeholder="e.g. article-fact-checker"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                  minLength={2}
                />
                <NeonInput
                  label="Description"
                  placeholder="Short goal of this prompt"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
                <NeonTextarea
                  label="System Prompt"
                  rows={2}
                  value={newSys}
                  onChange={(e) => setNewSys(e.target.value)}
                />
                <NeonTextarea
                  label="Template (v1)"
                  rows={5}
                  value={newTpl}
                  onChange={(e) => setNewTpl(e.target.value)}
                  required
                />
                <div className="mt-2 flex justify-end gap-2">
                  <NeonButton type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </NeonButton>
                  <NeonButton type="submit" variant="lime" loading={createPromptMutation.isPending}>
                    Create Prompt (v1)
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
