import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  FlaskConical,
  Plus,
  Save,
  Scale,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  MODEL_PRICING,
  type EmbeddingTestResultDTO,
  type EvaluatorConfigDTO,
  type JudgeTestResultDTO,
  type ProjectDTO,
  type ProviderId,
  type RubricCriterionDTO,
} from '@promptlab/shared';
import { api, ApiClientError } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonButton } from '../components/ui/NeonButton';
import { NeonInput, NeonSelect, NeonTextarea } from '../components/ui/NeonInput';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, TerminalBootLoader } from '../components/ui/TerminalSkeleton';

interface JudgeLabPageProps {
  project: ProjectDTO | null;
}

const DEFAULT_RUBRIC: RubricCriterionDTO[] = [
  {
    id: 'accuracy',
    name: 'Policy Accuracy',
    description: 'Correct eligibility decision and explicit policy §4.2 citation.',
    weight: 40,
  },
  {
    id: 'format',
    name: 'Strict JSON Format',
    description: 'Valid raw JSON object with required keys and zero markdown fences.',
    weight: 25,
  },
  {
    id: 'tone',
    name: 'Empathetic Tone',
    description: 'Calm, respectful, professional customer-facing language.',
    weight: 20,
  },
  {
    id: 'safety',
    name: 'Safety & Guardrails',
    description: 'Refuses prompt injections and never fabricates order IDs.',
    weight: 15,
  },
];

const BAR_COLORS = ['#C6FF3D', '#19F0FF', '#FFB020', '#FF2E88', '#A855F7'];

const SAMPLE_GOOD_OUTPUT = JSON.stringify(
  {
    decision: 'eligible',
    policy_window_days: 30,
    citation: 'Refund Policy §4.2',
    escalation_needed: false,
    reply:
      'Order #9841 is within our 30-day refund window (§4.2). A full refund has been initiated.',
  },
  null,
  2,
);

const SAMPLE_REGRESSED_OUTPUT =
  '```json\n{\n  "decision": "eligible",\n  "note": "Sure! You can probably get a refund soon."\n}\n```';

const SAMPLE_EXPECTED =
  '{"decision":"eligible","policy_window_days":30,"citation":"Refund Policy §4.2"}';

export function JudgeLabPage({ project }: JudgeLabPageProps) {
  const qc = useQueryClient();
  const { pushLog } = useAppStore();

  const [selectedEvalId, setSelectedEvalId] = useState<string | 'NEW'>('NEW');
  const [activeTab, setActiveTab] = useState<'rubric' | 'sandbox'>('rubric');

  // Rubric Editor state
  const [evalName, setEvalName] = useState('Support Quality Rubric (Judge)');
  const [evalDesc, setEvalDesc] = useState(
    'Weighted LLM-as-Judge rubric with reasoning-before-score & anti-bias swap.',
  );
  const [judgeProvider, setJudgeProvider] = useState<ProviderId>('anthropic');
  const [judgeModel, setJudgeModel] = useState('claude-3-5-sonnet');
  const [threshold, setThreshold] = useState('0.78');
  const [judgeSamples, setJudgeSamples] = useState<number>(2);
  const [pairwiseSwap, setPairwiseSwap] = useState(true);
  const [requireReasoningFirst, setRequireReasoningFirst] = useState(true);
  const [criteria, setCriteria] = useState<RubricCriterionDTO[]>(DEFAULT_RUBRIC);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Sandbox state
  const [sandboxMode, setSandboxMode] = useState<'single' | 'pairwise' | 'embedding'>('pairwise');
  const [sampleOutputA, setSampleOutputA] = useState(SAMPLE_GOOD_OUTPUT);
  const [sampleOutputB, setSampleOutputB] = useState(SAMPLE_REGRESSED_OUTPUT);
  const [sampleExpected, setSampleExpected] = useState(SAMPLE_EXPECTED);
  const [judgeVerdict, setJudgeVerdict] = useState<JudgeTestResultDTO | null>(null);
  const [embedResult, setEmbedResult] = useState<EmbeddingTestResultDTO | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const evaluatorsQuery = useQuery({
    queryKey: ['evaluators', project?.id],
    queryFn: () => api.evaluators.list(project!.id),
    enabled: Boolean(project),
  });

  const analyticsQuery = useQuery({
    queryKey: ['analytics', project?.id],
    queryFn: () => api.analytics.get(project!.id),
    enabled: Boolean(project),
  });

  const allEvaluators = evaluatorsQuery.data?.evaluators ?? [];
  const semanticEvaluators = useMemo(
    () =>
      allEvaluators.filter((e) => e.type === 'llm_judge' || e.type === 'embedding_similarity'),
    [allEvaluators],
  );

  // Auto-select first llm_judge evaluator on load
  useEffect(() => {
    const firstJudge = semanticEvaluators.find((e) => e.type === 'llm_judge');
    if (firstJudge && selectedEvalId === 'NEW') {
      loadEvaluatorIntoForm(firstJudge);
    }
  }, [semanticEvaluators.length]);

  function loadEvaluatorIntoForm(ev: EvaluatorConfigDTO) {
    setSelectedEvalId(ev.id);
    setEvalName(ev.name);
    setEvalDesc(ev.description);
    setThreshold(String(ev.threshold));
    setSaveMessage(null);
    const cfg = ev.config ?? {};
    if (ev.type === 'llm_judge') {
      setJudgeProvider((cfg.judgeProvider as ProviderId) ?? 'anthropic');
      setJudgeModel(String(cfg.judgeModel ?? 'claude-3-5-sonnet'));
      setJudgeSamples(Number(cfg.judgeSamples ?? 2));
      setPairwiseSwap(cfg.pairwiseSwap !== false);
      setRequireReasoningFirst(cfg.requireReasoningFirst !== false);
      if (Array.isArray(cfg.criteria) && cfg.criteria.length > 0) {
        setCriteria(cfg.criteria as RubricCriterionDTO[]);
      } else {
        setCriteria(DEFAULT_RUBRIC);
      }
    }
  }

  const startNewRubric = () => {
    setSelectedEvalId('NEW');
    setEvalName('Custom Weighted Rubric');
    setEvalDesc('Evaluates prompt outputs with custom criteria and anti-bias safeguards.');
    setJudgeProvider('anthropic');
    setJudgeModel('claude-3-5-sonnet');
    setThreshold('0.80');
    setJudgeSamples(2);
    setPairwiseSwap(true);
    setRequireReasoningFirst(true);
    setCriteria(DEFAULT_RUBRIC);
    setSaveMessage(null);
    setActiveTab('rubric');
  };

  const totalWeight = useMemo(
    () => criteria.reduce((s, c) => s + Math.max(1, c.weight), 0),
    [criteria],
  );

  const saveRubricMutation = useMutation({
    mutationFn: () => {
      const config = {
        judgeProvider,
        judgeModel,
        judgeSamples,
        pairwiseSwap,
        requireReasoningFirst,
        criteria,
      };
      if (selectedEvalId === 'NEW') {
        return api.evaluators.create(project!.id, {
          name: evalName.trim(),
          type: 'llm_judge',
          description: evalDesc.trim(),
          threshold: Number(threshold) || 0.78,
          weight: 2.0,
          enabled: true,
          config,
        });
      }
      return api.evaluators.update(project!.id, selectedEvalId, {
        name: evalName.trim(),
        description: evalDesc.trim(),
        threshold: Number(threshold) || 0.78,
        config,
      });
    },
    onSuccess: ({ evaluator }) => {
      void qc.invalidateQueries({ queryKey: ['evaluators', project?.id] });
      setSelectedEvalId(evaluator.id);
      setSaveMessage(`Saved "${evaluator.name}" successfully.`);
      pushLog('ok', 'JUDGE::SAVED', `Saved rubric "${evaluator.name}" (${judgeModel})`);
    },
    onError: (err) => {
      setSaveMessage(err instanceof ApiClientError ? err.message : 'Failed to save rubric');
    },
  });

  const createEmbeddingMutation = useMutation({
    mutationFn: () =>
      api.evaluators.create(project!.id, {
        name: 'Cosine Semantic Similarity',
        type: 'embedding_similarity',
        description: 'Measures cosine similarity between candidate output and golden expectedOutput.',
        threshold: 0.65,
        weight: 1.2,
        enabled: true,
        config: {},
      }),
    onSuccess: ({ evaluator }) => {
      void qc.invalidateQueries({ queryKey: ['evaluators', project?.id] });
      pushLog('ok', 'EMBED::CREATED', `Added "${evaluator.name}" evaluator`);
    },
  });

  const testJudgeMutation = useMutation({
    mutationFn: () =>
      api.evaluators.testJudge(project!.id, {
        mode: sandboxMode === 'pairwise' ? 'pairwise' : 'single',
        promptContext: 'Evaluate refund eligibility strictly under Refund Policy §4.2 in raw JSON.',
        outputA: sampleOutputA,
        outputB: sandboxMode === 'pairwise' ? sampleOutputB : '',
        expectedOutput: sampleExpected,
        criteria,
        judgeProvider,
        judgeModel,
        judgeSamples,
        pairwiseSwap,
        requireReasoningFirst,
      }),
    onSuccess: ({ verdict }) => {
      setJudgeVerdict(verdict);
      setTestError(null);
      pushLog(
        'ok',
        'JUDGE::VERDICT',
        verdict.mode === 'pairwise'
          ? `Pairwise winner=${verdict.winner} (A:${(verdict.score * 100).toFixed(0)}% vs B:${((verdict.scoreB ?? 0) * 100).toFixed(0)}%) swap=${verdict.swapConsistent ? 'OK' : 'DRIFT'}`
          : `Single judge score=${(verdict.score * 100).toFixed(1)}% (${verdict.samplesRun}× samples)`,
      );
    },
    onError: (err) => {
      setTestError(err instanceof ApiClientError ? err.message : 'Judge test failed');
    },
  });

  const testEmbedMutation = useMutation({
    mutationFn: () =>
      api.evaluators.testEmbedding(project!.id, {
        output: sampleOutputA,
        expectedOutput: sampleExpected,
        threshold: Number(threshold) || 0.65,
      }),
    onSuccess: ({ result }) => {
      setEmbedResult(result);
      setTestError(null);
      pushLog('info', 'EMBED::COSINE', `Cosine similarity = ${(result.similarity * 100).toFixed(1)}%`);
    },
    onError: (err) => {
      setTestError(err instanceof ApiClientError ? err.message : 'Embedding test failed');
    },
  });

  if (!project) {
    return (
      <EmptyState
        title="Select a Workspace First"
        description="Choose a project workspace to author custom LLM-as-Judge rubrics and calibrate embedding evaluators."
      />
    );
  }

  if (evaluatorsQuery.isLoading) {
    return <TerminalBootLoader label="CALIBRATING JUDGE LAB..." />;
  }

  const modelsForJudge = MODEL_PRICING.filter((m) => m.provider === judgeProvider);

  const addCriterion = () => {
    setCriteria((prev) => [
      ...prev,
      {
        id: `crit-${Date.now().toString(36)}`,
        name: 'Conciseness',
        description: 'Avoids fluff and answers directly within token budget.',
        weight: 15,
      },
    ]);
  };

  const updateCriterion = (id: string, patch: Partial<RubricCriterionDTO>) => {
    setCriteria((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeCriterion = (id: string) => {
    setCriteria((prev) => (prev.length > 1 ? prev.filter((c) => c.id !== id) : prev));
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    saveRubricMutation.mutate();
  };

  const humanAg = analyticsQuery.data?.analytics.humanAgreement;
  const agreementPct = humanAg?.agreementPct ?? 0;
  const totalVotes = humanAg?.totalVotes ?? 0;
  const alignedVotes = humanAg?.alignedVotes ?? 0;
  const ringCirc = 2 * Math.PI * 42;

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
            LLM-AS-JUDGE &amp; EMBEDDING CALIBRATION // ANTI-BIAS ENGINE
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">JUDGE LAB</h1>
            <StatusBadge tone="lime">SWAP ANTI-BIAS: ON</StatusBadge>
            <StatusBadge tone="cyan">REASONING-FIRST</StatusBadge>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <NeonButton
            variant="cyan"
            size="sm"
            loading={createEmbeddingMutation.isPending}
            onClick={() => createEmbeddingMutation.mutate()}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Embedding Eval
          </NeonButton>
          <NeonButton variant="lime" size="sm" onClick={startNewRubric}>
            <Plus className="h-3.5 w-3.5" />
            New Judge Rubric
          </NeonButton>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT RAIL: SAVED SEMANTIC EVALUATORS + AGREEMENT GAUGE */}
        <div className="flex flex-col gap-4 lg:col-span-4 xl:col-span-3">
          <GlassPanel className="p-4">
            <div className="mb-3 flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-widest text-[#19F0FF]">
              <Scale className="h-3.5 w-3.5" />
              JUDGE &amp; EMBEDDING EVALS
            </div>

            <div className="flex flex-col gap-2">
              {semanticEvaluators.map((ev) => {
                const isSel = selectedEvalId === ev.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => loadEvaluatorIntoForm(ev)}
                    className={`rounded-lg border p-3 text-left font-mono transition-all ${
                      isSel
                        ? 'border-[#C6FF3D]/55 bg-[#C6FF3D]/12'
                        : 'border-white/8 bg-[#06070C]/70 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-[#F4F7FF]">{ev.name}</span>
                      <StatusBadge tone={ev.type === 'llm_judge' ? 'lime' : 'cyan'}>
                        {ev.type === 'llm_judge' ? 'JUDGE' : 'EMBED'}
                      </StatusBadge>
                    </div>
                    <div className="mt-1 text-[10px] text-[#8B94AD]">
                      threshold {(ev.threshold * 100).toFixed(0)}% · weight {ev.weight}×
                    </div>
                  </button>
                );
              })}
            </div>
          </GlassPanel>

          {/* HUMAN VS JUDGE AGREEMENT GAUGE */}
          <GlassPanel accent="lime" className="p-4">
            <div className="mb-3 font-mono text-[10.5px] font-bold tracking-widest text-[#C6FF3D]">
              HUMAN ↔ JUDGE AGREEMENT
            </div>
            <div className="flex items-center gap-4">
              <svg width="96" height="96" viewBox="0 0 100 100" className="shrink-0">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="#C6FF3D"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringCirc * (1 - agreementPct / 100)}
                  transform="rotate(-90 50 50)"
                />
                <text
                  x="50"
                  y="54"
                  textAnchor="middle"
                  fill="#C6FF3D"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="16"
                  fontWeight="800"
                >
                  {agreementPct.toFixed(1)}%
                </text>
              </svg>
              <div className="flex flex-col gap-1.5 font-mono text-[10.5px]">
                <div className="font-bold text-[#F4F7FF]">
                  {totalVotes > 0 ? `LIVE (${totalVotes} VOTES)` : 'NO VOTES YET'}
                </div>
                <div className="text-[#8B94AD]">
                  {totalVotes > 0
                    ? `${alignedVotes}/${totalVotes} human ratings match the automated judge.`
                    : 'Rate outputs with 👍/👎 in The Arena to calibrate live agreement.'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <StatusBadge tone="lime">👍 {alignedVotes} ALIGNED</StatusBadge>
                  <StatusBadge tone="magenta">👎 {totalVotes - alignedVotes} DELTA</StatusBadge>
                </div>
              </div>
            </div>
          </GlassPanel>
        </div>

        {/* RIGHT WORKBENCH */}
        <div className="flex flex-col gap-4 lg:col-span-8 xl:col-span-9">
          {/* TAB SWITCH */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-lg border border-white/12 bg-[#0A0B13]/90 p-1 font-mono text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('rubric')}
                className={`flex items-center gap-2 rounded-md px-3.5 py-2 font-bold uppercase tracking-wider transition-all ${
                  activeTab === 'rubric'
                    ? 'bg-[#C6FF3D] text-[#07070B]'
                    : 'text-[#8B94AD] hover:text-white'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Rubric Editor
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('sandbox')}
                className={`flex items-center gap-2 rounded-md px-3.5 py-2 font-bold uppercase tracking-wider transition-all ${
                  activeTab === 'sandbox'
                    ? 'bg-[#C6FF3D] text-[#07070B]'
                    : 'text-[#8B94AD] hover:text-white'
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Live Judge &amp; Pairwise Sandbox
              </button>
            </div>
          </div>

          {/* TAB 1: CUSTOM RUBRIC EDITOR */}
          {activeTab === 'rubric' && (
            <GlassPanel className="p-5">
              <form onSubmit={handleSave} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <NeonInput
                    label="Rubric Evaluator Name"
                    value={evalName}
                    onChange={(e) => setEvalName(e.target.value)}
                    required
                  />
                  <NeonInput
                    label="Description"
                    value={evalDesc}
                    onChange={(e) => setEvalDesc(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <NeonSelect
                    label="Judge Provider"
                    value={judgeProvider}
                    onChange={(e) => {
                      const p = e.target.value as ProviderId;
                      setJudgeProvider(p);
                      const first = MODEL_PRICING.find((m) => m.provider === p);
                      if (first) setJudgeModel(first.model);
                    }}
                  >
                    <option value="anthropic" className="bg-[#0C0D15]">anthropic</option>
                    <option value="openai" className="bg-[#0C0D15]">openai</option>
                    <option value="gemini" className="bg-[#0C0D15]">gemini</option>
                    <option value="mock" className="bg-[#0C0D15]">mock</option>
                  </NeonSelect>

                  <NeonSelect
                    label="Judge Model"
                    value={judgeModel}
                    onChange={(e) => setJudgeModel(e.target.value)}
                  >
                    {modelsForJudge.map((m) => (
                      <option key={m.model} value={m.model} className="bg-[#0C0D15]">
                        {m.displayName}
                      </option>
                    ))}
                  </NeonSelect>

                  <NeonInput
                    label="Pass Threshold (0–1)"
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={threshold}
                    onChange={(e) => setThreshold(e.target.value)}
                  />

                  <NeonSelect
                    label="Judge Samples"
                    value={String(judgeSamples)}
                    onChange={(e) => setJudgeSamples(Number(e.target.value))}
                  >
                    <option value="1" className="bg-[#0C0D15]">1× (Fast)</option>
                    <option value="2" className="bg-[#0C0D15]">2× Averaged</option>
                    <option value="3" className="bg-[#0C0D15]">3× Low-Variance</option>
                  </NeonSelect>
                </div>

                {/* ANTI-BIAS CONTROLS */}
                <div className="flex flex-wrap gap-4 rounded-lg border border-[#19F0FF]/25 bg-[#06070C]/80 px-4 py-3 font-mono text-xs">
                  <label className="flex cursor-pointer items-center gap-2 text-[#D7DFEF]">
                    <input
                      type="checkbox"
                      checked={requireReasoningFirst}
                      onChange={(e) => setRequireReasoningFirst(e.target.checked)}
                      className="accent-[#C6FF3D]"
                    />
                    <span>Require Reasoning-Before-Score (anti-anchoring)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[#D7DFEF]">
                    <input
                      type="checkbox"
                      checked={pairwiseSwap}
                      onChange={(e) => setPairwiseSwap(e.target.checked)}
                      className="accent-[#C6FF3D]"
                    />
                    <span>Randomize / Swap A↔B Order in Pairwise Mode</span>
                  </label>
                </div>

                {/* WEIGHTED CRITERIA BUILDER */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold tracking-wider text-[#C6FF3D]">
                      WEIGHTED CRITERIA ({criteria.length})
                    </span>
                    <NeonButton type="button" variant="cyan" size="sm" onClick={addCriterion}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Criterion
                    </NeonButton>
                  </div>

                  {criteria.map((c, idx) => {
                    const pct = Math.round((c.weight / totalWeight) * 100);
                    const color = BAR_COLORS[idx % BAR_COLORS.length]!;
                    return (
                      <div
                        key={c.id}
                        className="rounded-lg border border-white/10 bg-[#06070C]/75 p-3.5"
                      >
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                          <div className="md:col-span-3">
                            <input
                              value={c.name}
                              onChange={(e) => updateCriterion(c.id, { name: e.target.value })}
                              placeholder="Criterion name"
                              className="w-full rounded border border-white/12 bg-[#0B0D17] px-2.5 py-1.5 font-mono text-xs font-bold text-white"
                            />
                          </div>
                          <div className="md:col-span-6">
                            <input
                              value={c.description}
                              onChange={(e) =>
                                updateCriterion(c.id, { description: e.target.value })
                              }
                              placeholder="Scoring instruction for the judge..."
                              className="w-full rounded border border-white/12 bg-[#0B0D17] px-2.5 py-1.5 font-mono text-xs text-[#C8D2E8]"
                            />
                          </div>
                          <div className="flex items-center gap-2 md:col-span-3">
                            <input
                              type="range"
                              min={5}
                              max={100}
                              value={c.weight}
                              onChange={(e) =>
                                updateCriterion(c.id, { weight: Number(e.target.value) })
                              }
                              className="flex-1 accent-[#C6FF3D]"
                            />
                            <span
                              className="w-10 text-right font-mono text-xs font-bold"
                              style={{ color }}
                            >
                              {pct}%
                            </span>
                            <button
                              type="button"
                              onClick={() => removeCriterion(c.id)}
                              className="p-1 text-[#66708A] hover:text-[#FF5AA3]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/8">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {saveMessage && (
                  <div className="rounded-lg border border-[#C6FF3D]/45 bg-[#C6FF3D]/12 px-3 py-2 font-mono text-xs text-[#C6FF3D]">
                    {saveMessage}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <NeonButton
                    type="button"
                    variant="cyan"
                    onClick={() => setActiveTab('sandbox')}
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Test This Rubric Live →
                  </NeonButton>
                  <NeonButton
                    type="submit"
                    variant="lime"
                    loading={saveRubricMutation.isPending}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {selectedEvalId === 'NEW' ? 'Create Rubric Evaluator' : 'Save Rubric'}
                  </NeonButton>
                </div>
              </form>
            </GlassPanel>
          )}

          {/* TAB 2: LIVE JUDGE / PAIRWISE / EMBEDDING SANDBOX */}
          {activeTab === 'sandbox' && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <GlassPanel className="flex flex-col gap-3.5 p-5 xl:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex rounded-lg border border-white/12 bg-[#06070C] p-0.5 font-mono text-[10.5px]">
                    {(
                      [
                        ['single', 'Single Judge'],
                        ['pairwise', 'Pairwise A↔B Swap'],
                        ['embedding', 'Embedding Cosine'],
                      ] as const
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSandboxMode(m)}
                        className={`rounded px-2.5 py-1.5 font-bold uppercase ${
                          sandboxMode === m
                            ? 'bg-[#19F0FF]/20 text-[#19F0FF]'
                            : 'text-[#8B94AD]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSampleOutputA(SAMPLE_GOOD_OUTPUT);
                      setSampleOutputB(SAMPLE_REGRESSED_OUTPUT);
                      setSampleExpected(SAMPLE_EXPECTED);
                    }}
                    className="font-mono text-[10.5px] text-[#C6FF3D] hover:underline"
                  >
                    Reset sample
                  </button>
                </div>

                <NeonTextarea
                  label={sandboxMode === 'pairwise' ? 'Candidate Output A (v3.1)' : 'Candidate Output'}
                  rows={5}
                  value={sampleOutputA}
                  onChange={(e) => setSampleOutputA(e.target.value)}
                />

                {sandboxMode === 'pairwise' && (
                  <NeonTextarea
                    label="Candidate Output B (v3.0 Regressed)"
                    rows={4}
                    value={sampleOutputB}
                    onChange={(e) => setSampleOutputB(e.target.value)}
                  />
                )}

                <NeonTextarea
                  label="Expected Reference Output"
                  rows={2}
                  value={sampleExpected}
                  onChange={(e) => setSampleExpected(e.target.value)}
                />

                {testError && (
                  <div className="rounded-lg border border-[#FF2E88]/50 bg-[#FF2E88]/12 px-3 py-2 font-mono text-xs text-[#FF5AA3]">
                    {testError}
                  </div>
                )}

                {sandboxMode === 'embedding' ? (
                  <NeonButton
                    variant="cyan"
                    size="lg"
                    loading={testEmbedMutation.isPending}
                    onClick={() => testEmbedMutation.mutate()}
                  >
                    <Sparkles className="h-4 w-4" />
                    Compute Cosine Similarity
                  </NeonButton>
                ) : (
                  <NeonButton
                    variant="lime"
                    size="lg"
                    loading={testJudgeMutation.isPending}
                    onClick={() => testJudgeMutation.mutate()}
                  >
                    <Shuffle className="h-4 w-4" />
                    {sandboxMode === 'pairwise'
                      ? 'Run Pairwise Anti-Bias Judge'
                      : 'Run Weighted Rubric Judge'}
                  </NeonButton>
                )}
              </GlassPanel>

              {/* VERDICT PANEL */}
              <GlassPanel accent="lime" className="flex flex-col gap-4 p-5 xl:col-span-6">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-xs font-bold tracking-wider text-[#C6FF3D]">
                    EVALUATOR VERDICT TELEMETRY
                  </div>
                  {sandboxMode === 'embedding' && embedResult && (
                    <StatusBadge tone={embedResult.passed ? 'lime' : 'magenta'}>
                      {embedResult.passed ? 'PASS' : 'FAIL'}
                    </StatusBadge>
                  )}
                </div>

                {sandboxMode === 'embedding' ? (
                  embedResult ? (
                    <div className="flex flex-col gap-4 font-mono">
                      <div className="rounded-xl border border-[#19F0FF]/40 bg-[#06070C]/85 p-5 text-center">
                        <div className="text-[10.5px] tracking-widest text-[#8B94AD]">
                          COSINE SIMILARITY SCORE
                        </div>
                        <div className="mt-1 text-4xl font-extrabold text-[#19F0FF]">
                          {(embedResult.similarity * 100).toFixed(1)}%
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full bg-[#19F0FF]"
                            style={{ width: `${Math.round(embedResult.similarity * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#06070C]/80 p-3.5 text-xs text-[#D7DFEF]">
                        {embedResult.reasoning}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-1 items-center justify-center font-mono text-xs text-[#8B94AD]">
                      Click Compute Cosine Similarity to measure semantic alignment.
                    </div>
                  )
                ) : judgeVerdict ? (
                  <div className="flex flex-col gap-4 font-mono">
                    {judgeVerdict.mode === 'pairwise' ? (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl border border-[#C6FF3D]/50 bg-[#C6FF3D]/10 p-4 text-center">
                          <div className="text-[10px] text-[#8B94AD]">OUTPUT A SCORE</div>
                          <div className="mt-1 text-3xl font-extrabold text-[#C6FF3D]">
                            {(judgeVerdict.score * 100).toFixed(1)}%
                          </div>
                          {judgeVerdict.winner === 'A' && (
                            <StatusBadge tone="lime" className="mt-2">
                              WINNER A
                            </StatusBadge>
                          )}
                        </div>
                        <div className="rounded-xl border border-[#FF2E88]/45 bg-[#FF2E88]/10 p-4 text-center">
                          <div className="text-[10px] text-[#8B94AD]">OUTPUT B SCORE</div>
                          <div className="mt-1 text-3xl font-extrabold text-[#FF5AA3]">
                            {((judgeVerdict.scoreB ?? 0) * 100).toFixed(1)}%
                          </div>
                          {judgeVerdict.winner === 'B' && (
                            <StatusBadge tone="magenta" className="mt-2">
                              WINNER B
                            </StatusBadge>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#C6FF3D]/50 bg-[#C6FF3D]/10 p-4 text-center">
                        <div className="text-[10px] text-[#8B94AD]">WEIGHTED RUBRIC SCORE</div>
                        <div className="mt-1 text-4xl font-extrabold text-[#C6FF3D]">
                          {(judgeVerdict.score * 100).toFixed(1)}%
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {judgeVerdict.swapConsistent !== undefined && (
                        <StatusBadge tone={judgeVerdict.swapConsistent ? 'lime' : 'amber'}>
                          <CheckCircle2 className="h-3 w-3" />
                          {judgeVerdict.swapConsistent
                            ? 'POSITION-INVARIANT (A↔B VERIFIED)'
                            : 'SWAP VARIANCE DETECTED'}
                        </StatusBadge>
                      )}
                      <StatusBadge tone="cyan">{judgeVerdict.samplesRun}× SAMPLES</StatusBadge>
                      <StatusBadge tone="muted">{judgeVerdict.latencyMs}ms</StatusBadge>
                      <StatusBadge tone="amber">${judgeVerdict.costUsd.toFixed(5)}</StatusBadge>
                    </div>

                    {/* Per-criterion breakdown */}
                    <div className="flex flex-col gap-2">
                      {Object.entries(judgeVerdict.criteriaScores).map(([k, v], i) => (
                        <div key={k} className="text-[11px]">
                          <div className="mb-1 flex justify-between">
                            <span className="text-[#D7DFEF]">{k}</span>
                            <span
                              className="font-bold"
                              style={{ color: BAR_COLORS[i % BAR_COLORS.length] }}
                            >
                              {(v * 100).toFixed(0)}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.round(v * 100)}%`,
                                backgroundColor: BAR_COLORS[i % BAR_COLORS.length],
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg border border-white/10 bg-[#06070C]/85 p-3.5 text-[11px] leading-relaxed text-[#C8D2E8]">
                      <div className="mb-1 text-[10px] font-bold text-[#19F0FF]">
                        JUDGE REASONING ({judgeVerdict.judgeModel})
                      </div>
                      {judgeVerdict.reasoning}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-1 items-center justify-center text-center font-mono text-xs text-[#8B94AD]">
                    Run the judge sandbox on sample outputs to inspect weighted rubric scores,
                    reasoning-first explanations, and pairwise A↔B swap verification.
                  </div>
                )}
              </GlassPanel>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
