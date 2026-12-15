import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Database,
  FileUp,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { DatasetDTO, ProjectDTO, TestCaseDTO } from '@promptlab/shared';
import { api, ApiClientError } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { GlassPanel } from '../components/ui/GlassPanel';
import { NeonButton } from '../components/ui/NeonButton';
import { NeonInput, NeonSelect, NeonTextarea } from '../components/ui/NeonInput';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, TerminalBootLoader } from '../components/ui/TerminalSkeleton';

interface DatasetsPageProps {
  project: ProjectDTO | null;
}

const SAMPLE_CSV = `name,ticket,refund_policy,expectedOutput,tags
TC-CSV-001,"Order #8812 bought 5 days ago, wrong color delivered.","Refund Policy §4.2: Full refund within 30 days.","{\\"decision\\":\\"eligible\\"}",happy-path;csv
TC-CSV-002,"Order #7109 bought 62 days ago, customer wants cash refund.","Refund Policy §4.2: Full refund within 30 days.","{\\"decision\\":\\"ineligible\\"}",boundary;csv`;

const SAMPLE_JSON = JSON.stringify(
  [
    {
      name: 'TC-JSON-001',
      input: {
        ticket: 'Order #5540 arrived 14 days ago with a broken zipper.',
        refund_policy: 'Refund Policy §4.2: Full refund within 30 days.',
      },
      expectedOutput: '{"decision":"eligible","policy_window_days":30}',
      tags: ['json-import', 'damaged'],
    },
  ],
  null,
  2,
);

export function DatasetsPage({ project }: DatasetsPageProps) {
  const qc = useQueryClient();
  const { pushLog } = useAppStore();

  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTag, setActiveTag] = useState<string>('ALL');

  // Create dataset modal
  const [createDsOpen, setCreateDsOpen] = useState(false);
  const [dsName, setDsName] = useState('');
  const [dsDesc, setDsDesc] = useState('');

  // Add single test case inline form
  const [addingCase, setAddingCase] = useState(false);
  const [newCaseName, setNewCaseName] = useState('');
  const [newCaseInputJson, setNewCaseInputJson] = useState('{\n  "ticket": "",\n  "refund_policy": "Refund Policy §4.2: 30 days."\n}');
  const [newCaseExpected, setNewCaseExpected] = useState('');
  const [newCaseTags, setNewCaseTags] = useState('manual');
  const [caseError, setCaseError] = useState<string | null>(null);

  // Inline row edit state
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editInputJson, setEditInputJson] = useState('');
  const [editExpected, setEditExpected] = useState('');
  const [editTags, setEditTags] = useState('');

  // Import CSV/JSON modal
  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importPayload, setImportPayload] = useState(SAMPLE_CSV);
  const [importError, setImportError] = useState<string | null>(null);

  // AI Generator bar
  const [genOpen, setGenOpen] = useState(false);
  const [genCount, setGenCount] = useState('5');
  const [genStrategy, setGenStrategy] = useState<'mixed' | 'edge_cases' | 'adversarial'>('mixed');

  const datasetsQuery = useQuery({
    queryKey: ['datasets', project?.id],
    queryFn: () => api.datasets.list(project!.id),
    enabled: Boolean(project),
  });

  const datasets = datasetsQuery.data?.datasets ?? [];
  const activeDataset: DatasetDTO | null =
    datasets.find((d) => d.id === selectedDatasetId) ?? datasets[0] ?? null;

  useEffect(() => {
    if (activeDataset) {
      setSelectedDatasetId(activeDataset.id);
    }
  }, [activeDataset?.id]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const tc of activeDataset?.testCases ?? []) {
      for (const t of tc.tags) set.add(t);
    }
    return ['ALL', ...Array.from(set)];
  }, [activeDataset]);

  const filteredCases = useMemo(() => {
    if (!activeDataset) return [];
    const q = searchTerm.trim().toLowerCase();
    return activeDataset.testCases.filter((tc) => {
      const tagOk = activeTag === 'ALL' || tc.tags.includes(activeTag);
      const qOk =
        !q ||
        tc.name.toLowerCase().includes(q) ||
        JSON.stringify(tc.input).toLowerCase().includes(q) ||
        tc.expectedOutput.toLowerCase().includes(q);
      return tagOk && qOk;
    });
  }, [activeDataset, searchTerm, activeTag]);

  const createDatasetMutation = useMutation({
    mutationFn: () =>
      api.datasets.create(project!.id, {
        name: dsName.trim(),
        description: dsDesc.trim(),
        tags: [],
        testCases: [],
      }),
    onSuccess: ({ dataset }) => {
      void qc.invalidateQueries({ queryKey: ['datasets', project?.id] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setSelectedDatasetId(dataset.id);
      setCreateDsOpen(false);
      setDsName('');
      setDsDesc('');
      pushLog('ok', 'DATASET::CREATED', `Created dataset "${dataset.name}"`);
    },
  });

  const deleteDatasetMutation = useMutation({
    mutationFn: (id: string) => api.datasets.remove(project!.id, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['datasets', project?.id] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setSelectedDatasetId(null);
      pushLog('warn', 'DATASET::DELETED', 'Deleted dataset');
    },
  });

  const addCaseMutation = useMutation({
    mutationFn: (payload: { name: string; input: Record<string, string>; expectedOutput: string; tags: string[] }) =>
      api.datasets.addCase(project!.id, activeDataset!.id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['datasets', project?.id] });
      setAddingCase(false);
      setNewCaseName('');
      setNewCaseExpected('');
      setCaseError(null);
      pushLog('ok', 'DATASET::CASE_ADDED', 'Added new test case');
    },
    onError: (err) => {
      setCaseError(err instanceof ApiClientError ? err.message : 'Failed to add test case');
    },
  });

  const updateCaseMutation = useMutation({
    mutationFn: (payload: {
      caseId: string;
      name: string;
      input: Record<string, string>;
      expectedOutput: string;
      tags: string[];
    }) =>
      api.datasets.updateCase(project!.id, activeDataset!.id, payload.caseId, {
        name: payload.name,
        input: payload.input,
        expectedOutput: payload.expectedOutput,
        tags: payload.tags,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['datasets', project?.id] });
      setEditingCaseId(null);
      setCaseError(null);
      pushLog('info', 'DATASET::CASE_UPDATED', 'Saved inline test case edits');
    },
    onError: (err) => {
      setCaseError(err instanceof ApiClientError ? err.message : 'Failed to update case');
    },
  });

  const deleteCaseMutation = useMutation({
    mutationFn: (caseId: string) =>
      api.datasets.removeCase(project!.id, activeDataset!.id, caseId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['datasets', project?.id] });
      pushLog('warn', 'DATASET::CASE_DELETED', 'Removed test case');
    },
  });

  const importMutation = useMutation({
    mutationFn: () =>
      api.datasets.importCases(project!.id, activeDataset!.id, {
        format: importFormat,
        payload: importPayload,
      }),
    onSuccess: ({ importedCount }) => {
      void qc.invalidateQueries({ queryKey: ['datasets', project?.id] });
      setImportOpen(false);
      setImportError(null);
      pushLog('ok', 'DATASET::IMPORTED', `Imported ${importedCount} ${importFormat.toUpperCase()} cases`);
    },
    onError: (err) => {
      setImportError(err instanceof ApiClientError ? err.message : 'Import failed');
    },
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      api.datasets.generateCases(project!.id, activeDataset!.id, {
        count: Number(genCount),
        strategy: genStrategy,
      }),
    onSuccess: ({ generatedCount, usedMock }) => {
      void qc.invalidateQueries({ queryKey: ['datasets', project?.id] });
      setGenOpen(false);
      pushLog(
        'ok',
        'AI::CASES_GENERATED',
        `Synthesized ${generatedCount} ${genStrategy} cases (${usedMock ? 'MOCK' : 'LIVE'})`,
      );
    },
  });

  if (!project) {
    return (
      <EmptyState
        title="Select a Workspace First"
        description="Datasets belong to a workspace. Switch or create a project to manage test cases."
      />
    );
  }

  if (datasetsQuery.isLoading) {
    return <TerminalBootLoader label="LOADING TEST DATASETS..." />;
  }

  const startInlineEdit = (tc: TestCaseDTO) => {
    setEditingCaseId(tc.id);
    setEditName(tc.name);
    setEditInputJson(JSON.stringify(tc.input, null, 2));
    setEditExpected(tc.expectedOutput);
    setEditTags(tc.tags.join(', '));
    setCaseError(null);
  };

  const handleSaveNewCase = (e: FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(newCaseInputJson) as Record<string, unknown>;
      const input: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) input[k] = String(v ?? '');
      addCaseMutation.mutate({
        name: newCaseName.trim() || `TC-${Date.now().toString(36).slice(-4)}`,
        input,
        expectedOutput: newCaseExpected,
        tags: newCaseTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
    } catch {
      setCaseError('Input Variables must be valid JSON (e.g. {"ticket": "..."}).');
    }
  };

  const handleSaveInlineEdit = (caseId: string) => {
    try {
      const parsed = JSON.parse(editInputJson) as Record<string, unknown>;
      const input: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) input[k] = String(v ?? '');
      updateCaseMutation.mutate({
        caseId,
        name: editName.trim(),
        input,
        expectedOutput: editExpected,
        tags: editTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
    } catch {
      setCaseError('Input JSON is invalid. Fix JSON syntax before saving.');
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.json')) setImportFormat('json');
    else setImportFormat('csv');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImportPayload(reader.result);
    };
    reader.readAsText(file);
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
            TEST SUITES // GOLDEN &amp; ADVERSARIAL EVALUATION CASES
          </div>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">DATASETS</h1>
            <StatusBadge tone="cyan">{datasets.length} SUITES</StatusBadge>
          </div>
        </div>

        <NeonButton variant="lime" size="sm" onClick={() => setCreateDsOpen(true)}>
          <Plus className="h-4 w-4" />
          New Dataset
        </NeonButton>
      </div>

      {datasets.length === 0 ? (
        <EmptyState
          title="No Datasets in This Workspace"
          description="Create a test dataset, import CSV/JSON rows, or AI-generate adversarial edge cases to benchmark your prompts."
          actionLabel="Create First Dataset"
          onAction={() => setCreateDsOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT: DATASETS LIST */}
          <GlassPanel className="h-fit p-3.5 lg:col-span-3">
            <div className="mb-2.5 flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-widest text-[#8B94AD]">
              <Database className="h-3.5 w-3.5 text-[#19F0FF]" />
              DATASETS
            </div>
            <div className="flex flex-col gap-1.5">
              {datasets.map((ds) => {
                const sel = ds.id === activeDataset?.id;
                return (
                  <div
                    key={ds.id}
                    onClick={() => {
                      setSelectedDatasetId(ds.id);
                      setActiveTag('ALL');
                    }}
                    className={`group flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 transition-all ${
                      sel
                        ? 'border-[#19F0FF]/50 bg-[#19F0FF]/12 text-[#F4F7FF]'
                        : 'border-white/8 bg-white/[0.02] text-[#9BA4BC] hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-mono text-xs font-bold">{ds.name}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#66708A]">
                        {ds.testCaseCount} test case{ds.testCaseCount === 1 ? '' : 's'}
                      </div>
                    </div>
                    <button
                      type="button"
                      title="Delete dataset"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteDatasetMutation.mutate(ds.id);
                      }}
                      className="rounded p-1 text-[#66708A] opacity-0 hover:text-[#FF5AA3] group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </GlassPanel>

          {/* RIGHT: TEST CASES TABLE & ACTIONS */}
          {activeDataset && (
            <div className="flex flex-col gap-4 lg:col-span-9">
              <GlassPanel className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-mono text-base font-bold text-[#F4F7FF]">
                        {activeDataset.name}
                      </h2>
                      <StatusBadge tone="lime">{activeDataset.testCaseCount} CASES</StatusBadge>
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-[#8B94AD]">
                      {activeDataset.description || 'Structured variable inputs and optional expected outputs.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <NeonButton variant="ghost" size="sm" onClick={() => setAddingCase((v) => !v)}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Case
                    </NeonButton>
                    <NeonButton
                      variant="cyan"
                      size="sm"
                      onClick={() => {
                        setImportError(null);
                        setImportOpen(true);
                      }}
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      Import CSV / JSON
                    </NeonButton>
                    <NeonButton variant="lime" size="sm" onClick={() => setGenOpen((v) => !v)}>
                      <Sparkles className="h-3.5 w-3.5" />
                      AI Generate Cases
                    </NeonButton>
                  </div>
                </div>

                {/* AI GENERATE BAR */}
                {genOpen && (
                  <div className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-[#C6FF3D]/40 bg-[#C6FF3D]/8 p-3.5">
                    <div className="w-28">
                      <NeonSelect
                        label="Count"
                        value={genCount}
                        onChange={(e) => setGenCount(e.target.value)}
                      >
                        <option value="3" className="bg-[#0C0D15]">3 cases</option>
                        <option value="5" className="bg-[#0C0D15]">5 cases</option>
                        <option value="8" className="bg-[#0C0D15]">8 cases</option>
                      </NeonSelect>
                    </div>
                    <div className="w-48">
                      <NeonSelect
                        label="Focus Strategy"
                        value={genStrategy}
                        onChange={(e) =>
                          setGenStrategy(e.target.value as 'mixed' | 'edge_cases' | 'adversarial')
                        }
                      >
                        <option value="mixed" className="bg-[#0C0D15]">Mixed (Edge + Adversarial)</option>
                        <option value="edge_cases" className="bg-[#0C0D15]">Boundary Edge Cases</option>
                        <option value="adversarial" className="bg-[#0C0D15]">Adversarial / Injections</option>
                      </NeonSelect>
                    </div>
                    <NeonButton
                      variant="lime"
                      size="md"
                      loading={generateMutation.isPending}
                      onClick={() => generateMutation.mutate()}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Synthesize &amp; Append
                    </NeonButton>
                    <NeonButton variant="ghost" size="md" onClick={() => setGenOpen(false)}>
                      Cancel
                    </NeonButton>
                  </div>
                )}

                {/* ADD NEW TEST CASE INLINE FORM */}
                {addingCase && (
                  <form
                    onSubmit={handleSaveNewCase}
                    className="mt-4 flex flex-col gap-3 rounded-lg border border-[#19F0FF]/40 bg-[#06070C]/90 p-4"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <NeonInput
                        label="Case ID / Name"
                        placeholder="TC-007_multi_currency"
                        value={newCaseName}
                        onChange={(e) => setNewCaseName(e.target.value)}
                        required
                      />
                      <NeonInput
                        label="Tags (comma-separated)"
                        placeholder="edge-case, refund"
                        value={newCaseTags}
                        onChange={(e) => setNewCaseTags(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <NeonTextarea
                        label="Input Variables (JSON)"
                        rows={3}
                        value={newCaseInputJson}
                        onChange={(e) => setNewCaseInputJson(e.target.value)}
                        required
                      />
                      <NeonTextarea
                        label="Expected Output (Optional)"
                        rows={3}
                        value={newCaseExpected}
                        onChange={(e) => setNewCaseExpected(e.target.value)}
                        placeholder='e.g. {"decision":"eligible"}'
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <NeonButton type="button" variant="ghost" size="sm" onClick={() => setAddingCase(false)}>
                        Cancel
                      </NeonButton>
                      <NeonButton type="submit" variant="lime" size="sm" loading={addCaseMutation.isPending}>
                        Save Test Case
                      </NeonButton>
                    </div>
                  </form>
                )}

                {caseError && (
                  <div className="mt-3 rounded-lg border border-[#FF2E88]/50 bg-[#FF2E88]/12 px-3 py-2 font-mono text-xs text-[#FF5AA3]">
                    {caseError}
                  </div>
                )}

                {/* SEARCH + TAG FILTER */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5">
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#66708A]" />
                    <input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Filter cases..."
                      className="w-full rounded-lg border border-white/12 bg-[#06070C] py-2 pl-8 pr-3 font-mono text-xs text-white placeholder:text-[#5B647D] focus:border-[#19F0FF]/60 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {allTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setActiveTag(tag)}
                        className={`rounded-md border px-2 py-1 font-mono text-[10px] uppercase transition-colors ${
                          activeTag === tag
                            ? 'border-[#C6FF3D]/55 bg-[#C6FF3D]/15 text-[#C6FF3D]'
                            : 'border-white/10 bg-white/[0.03] text-[#8B94AD] hover:text-white'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              </GlassPanel>

              {/* TEST CASES TABLE */}
              <GlassPanel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left font-mono text-xs">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#06070C]/80 text-[10px] tracking-widest text-[#68728C]">
                        <th className="w-[18%] px-3 py-2.5">CASE</th>
                        <th className="w-[32%] px-3 py-2.5">INPUT VARIABLES</th>
                        <th className="w-[24%] px-3 py-2.5">EXPECTED OUTPUT</th>
                        <th className="w-[16%] px-3 py-2.5">TAGS</th>
                        <th className="w-[10%] px-3 py-2.5 text-right">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCases.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-[#8B94AD]">
                            No test cases match your filter. Add a case, import CSV/JSON, or click AI Generate.
                          </td>
                        </tr>
                      ) : (
                        filteredCases.map((tc) => {
                          const isEdit = editingCaseId === tc.id;
                          return (
                            <tr
                              key={tc.id}
                              className="border-b border-white/5 align-top transition-colors hover:bg-white/[0.02]"
                            >
                              <td className="px-4 py-3 font-bold text-[#F4F7FF]">
                                {isEdit ? (
                                  <input
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    className="w-36 rounded border border-[#19F0FF]/50 bg-[#06070C] px-2 py-1 text-xs"
                                  />
                                ) : (
                                  tc.name
                                )}
                              </td>
                              <td className="max-w-xs px-4 py-3 text-[11px] text-[#C8D2E8]">
                                {isEdit ? (
                                  <textarea
                                    rows={4}
                                    value={editInputJson}
                                    onChange={(e) => setEditInputJson(e.target.value)}
                                    className="w-full min-w-[220px] rounded border border-[#19F0FF]/50 bg-[#06070C] p-2 text-[11px]"
                                  />
                                ) : (
                                  <div className="flex flex-col gap-1">
                                    {Object.entries(tc.input).map(([k, v]) => (
                                      <div key={k} className="line-clamp-2">
                                        <span className="text-[#19F0FF]">{k}:</span>{' '}
                                        <span className="text-[#B8C2D8]">{v}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="max-w-xs px-4 py-3 text-[11px] text-[#9BA4BC]">
                                {isEdit ? (
                                  <textarea
                                    rows={3}
                                    value={editExpected}
                                    onChange={(e) => setEditExpected(e.target.value)}
                                    className="w-full min-w-[180px] rounded border border-[#19F0FF]/50 bg-[#06070C] p-2 text-[11px]"
                                  />
                                ) : (
                                  <span className="line-clamp-3">
                                    {tc.expectedOutput || <em className="text-[#55607B]">optional</em>}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {isEdit ? (
                                  <input
                                    value={editTags}
                                    onChange={(e) => setEditTags(e.target.value)}
                                    className="w-32 rounded border border-[#19F0FF]/50 bg-[#06070C] px-2 py-1 text-[11px]"
                                  />
                                ) : (
                                  <div className="flex flex-wrap gap-1">
                                    {tc.tags.map((t) => (
                                      <StatusBadge
                                        key={t}
                                        tone={
                                          t === 'adversarial' || t === 'security'
                                            ? 'magenta'
                                            : t === 'ai-generated'
                                              ? 'lime'
                                              : 'cyan'
                                        }
                                      >
                                        {t}
                                      </StatusBadge>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {isEdit ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveInlineEdit(tc.id)}
                                        className="rounded border border-[#C6FF3D]/50 bg-[#C6FF3D]/15 p-1.5 text-[#C6FF3D]"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingCaseId(null)}
                                        className="rounded border border-white/15 p-1.5 text-[#8B94AD]"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        title="Edit inline"
                                        onClick={() => startInlineEdit(tc)}
                                        className="rounded border border-white/10 p-1.5 text-[#8B94AD] hover:border-[#19F0FF]/50 hover:text-[#19F0FF]"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Delete case"
                                        onClick={() => deleteCaseMutation.mutate(tc.id)}
                                        className="rounded border border-white/10 p-1.5 text-[#8B94AD] hover:border-[#FF2E88]/50 hover:text-[#FF5AA3]"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </GlassPanel>
            </div>
          )}
        </div>
      )}

      {/* CREATE DATASET MODAL */}
      <AnimatePresence>
        {createDsOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#05060B]/80 px-4 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCreateDsOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-[#19F0FF]/45 bg-[#0D0F1A]/95 p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-lg font-bold">New Evaluation Dataset</h2>
                <button
                  type="button"
                  onClick={() => setCreateDsOpen(false)}
                  className="rounded border border-white/10 p-1 text-[#8B94AD]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createDatasetMutation.mutate();
                }}
                className="flex flex-col gap-3.5"
              >
                <NeonInput
                  label="Dataset Name"
                  placeholder="e.g. billing-edge-cases-v1"
                  value={dsName}
                  onChange={(e) => setDsName(e.target.value)}
                  required
                  minLength={2}
                />
                <NeonTextarea
                  label="Description"
                  rows={3}
                  value={dsDesc}
                  onChange={(e) => setDsDesc(e.target.value)}
                  placeholder="What scenarios does this test suite cover?"
                />
                <div className="mt-2 flex justify-end gap-2">
                  <NeonButton type="button" variant="ghost" onClick={() => setCreateDsOpen(false)}>
                    Cancel
                  </NeonButton>
                  <NeonButton type="submit" variant="lime" loading={createDatasetMutation.isPending}>
                    Create Dataset
                  </NeonButton>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* IMPORT CSV / JSON MODAL */}
      <AnimatePresence>
        {importOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#05060B]/80 px-4 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setImportOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-xl border border-[#19F0FF]/50 bg-[#0D0F1A]/95 p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-lg font-bold">Import Test Cases (CSV / JSON)</h2>
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="rounded border border-white/10 p-1 text-[#8B94AD]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex rounded-lg border border-white/12 bg-[#06070C] p-0.5 font-mono text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setImportFormat('csv');
                      setImportPayload(SAMPLE_CSV);
                    }}
                    className={`rounded px-3 py-1.5 font-bold uppercase ${
                      importFormat === 'csv' ? 'bg-[#19F0FF]/20 text-[#19F0FF]' : 'text-[#8B94AD]'
                    }`}
                  >
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportFormat('json');
                      setImportPayload(SAMPLE_JSON);
                    }}
                    className={`rounded px-3 py-1.5 font-bold uppercase ${
                      importFormat === 'json' ? 'bg-[#19F0FF]/20 text-[#19F0FF]' : 'text-[#8B94AD]'
                    }`}
                  >
                    JSON
                  </button>
                </div>

                <label className="cursor-pointer rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 font-mono text-xs text-[#D7DFEF] hover:border-[#19F0FF]/50">
                  Upload .csv / .json file
                  <input
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <NeonTextarea
                label={`Paste ${importFormat.toUpperCase()} payload`}
                rows={9}
                value={importPayload}
                onChange={(e) => setImportPayload(e.target.value)}
              />

              {importError && (
                <div className="mt-3 rounded-lg border border-[#FF2E88]/50 bg-[#FF2E88]/12 px-3 py-2 font-mono text-xs text-[#FF5AA3]">
                  {importError}
                </div>
              )}

              <div className="mt-4 flex justify-end gap-2">
                <NeonButton type="button" variant="ghost" onClick={() => setImportOpen(false)}>
                  Cancel
                </NeonButton>
                <NeonButton
                  type="button"
                  variant="lime"
                  loading={importMutation.isPending}
                  onClick={() => importMutation.mutate()}
                >
                  Import Cases
                </NeonButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
