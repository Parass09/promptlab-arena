import { memo, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Coins, Grid3X3, ThumbsDown, ThumbsUp, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { HeatmapCellDTO, ProjectDTO } from '@promptlab/shared';
import { api } from '../lib/api';
import { GlassPanel } from '../components/ui/GlassPanel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, TerminalBootLoader } from '../components/ui/TerminalSkeleton';
import { useAppStore } from '../store/useAppStore';

interface HeatmapPageProps {
  project: ProjectDTO | null;
}

function cellColors(score: number) {
  if (score >= 0.9) {
    return {
      bg: 'rgba(198,255,61,0.20)',
      fg: '#C6FF3D',
      border: 'rgba(198,255,61,0.45)',
    };
  }
  if (score >= 0.8) {
    return {
      bg: 'rgba(25,240,255,0.16)',
      fg: '#19F0FF',
      border: 'rgba(25,240,255,0.40)',
    };
  }
  if (score >= 0.65) {
    return {
      bg: 'rgba(255,176,32,0.19)',
      fg: '#FFB020',
      border: 'rgba(255,176,32,0.45)',
    };
  }
  return {
    bg: 'rgba(255,46,136,0.26)',
    fg: '#FF6AAE',
    border: 'rgba(255,46,136,0.65)',
  };
}

function simpleLineDiff(prevText: string, currText: string) {
  const prevLines = prevText.split('\n');
  const currLines = currText.split('\n');
  const prevSet = new Set(prevLines);
  const currSet = new Set(currLines);
  return {
    removed: prevLines.filter((l) => !currSet.has(l)),
    added: currLines.filter((l) => !prevSet.has(l)),
    prevLines,
    currLines,
  };
}

const HeatmapCellButton = memo(function HeatmapCellButton({
  cell,
  selected,
  onHover,
  onLeave,
  onClick,
}: {
  cell: HeatmapCellDTO;
  selected: boolean;
  onHover: (cell: HeatmapCellDTO) => void;
  onLeave: () => void;
  onClick: (cell: HeatmapCellDTO) => void;
}) {
  const c = cellColors(cell.score);
  const delta = cell.prevScore !== null ? cell.score - cell.prevScore : null;
  return (
    <button
      type="button"
      onMouseEnter={() => onHover(cell)}
      onMouseLeave={onLeave}
      onClick={() => onClick(cell)}
      style={{ backgroundColor: c.bg, color: c.fg, borderColor: selected ? '#FFFFFF' : c.border }}
      className={`flex h-11 w-full flex-col items-center justify-center rounded-md border font-mono text-xs font-bold transition-transform hover:z-10 hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
        selected ? 'ring-2 ring-white shadow-[0_0_20px_rgba(255,255,255,0.35)]' : ''
      }`}
    >
      <span>{cell.score.toFixed(2)}</span>
      {delta !== null && Math.abs(delta) >= 0.02 && (
        <span className="text-[9px] opacity-85">
          {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
        </span>
      )}
    </button>
  );
});

export function HeatmapPage({ project }: HeatmapPageProps) {
  const qc = useQueryClient();
  const { setActiveNav, pushLog } = useAppStore();
  const [zoom, setZoom] = useState(1);
  const [onlyRegressed, setOnlyRegressed] = useState(false);
  const [modelFilter, setModelFilter] = useState('ALL');
  const [hoveredCell, setHoveredCell] = useState<HeatmapCellDTO | null>(null);
  const [selectedCell, setSelectedCell] = useState<HeatmapCellDTO | null>(null);
  const [cellVote, setCellVote] = useState<'up' | 'down' | null>(null);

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
      setCellVote(result.humanFeedback);
      void qc.invalidateQueries({ queryKey: ['analytics', project?.id] });
      pushLog(
        'info',
        'HEATMAP::FEEDBACK',
        `Voted ${result.humanFeedback ?? 'clear'} · Agreement ${humanAgreement.agreementPct ?? '—'}%`,
      );
    },
  });

  const matrixQuery = useQuery({
    queryKey: ['runs-matrix', project?.id],
    queryFn: () => api.runs.matrix(project!.id),
    enabled: Boolean(project),
  });

  const matrix = matrixQuery.data?.matrix;

  const uniqueModels = useMemo(() => {
    const s = new Set<string>();
    for (const c of matrix?.columns ?? []) s.add(c.model);
    return ['ALL', ...Array.from(s)];
  }, [matrix]);

  const visibleColumns = useMemo(() => {
    return (matrix?.columns ?? []).filter(
      (c) => modelFilter === 'ALL' || c.model === modelFilter,
    );
  }, [matrix, modelFilter]);

  const visibleRows = useMemo(() => {
    if (!matrix) return [];
    if (!onlyRegressed) return matrix.rows;
    return matrix.rows.filter((row) =>
      visibleColumns.some((col) => {
        const cell = matrix.cells[`${row.testCaseId}::${col.colKey}`];
        return cell && (cell.score < 0.72 || (cell.prevScore !== null && cell.score - cell.prevScore < -0.04));
      }),
    );
  }, [matrix, visibleColumns, onlyRegressed]);

  const regressionCount = useMemo(() => {
    if (!matrix) return 0;
    return Object.values(matrix.cells).filter((c) => c.score < 0.7).length;
  }, [matrix]);

  if (!project) {
    return (
      <EmptyState
        title="Select a Workspace First"
        description="Choose a project workspace to inspect its Test-Case Heatmap."
      />
    );
  }

  if (matrixQuery.isLoading) {
    return <TerminalBootLoader label="RENDERING TEST-CASE HEATMAP MATRIX..." />;
  }

  if (!matrix || matrix.rows.length === 0 || matrix.columns.length === 0) {
    return (
      <EmptyState
        code="NO MATRIX DATA // 0 COMPLETED RUNS"
        title="No Completed Evaluation Runs Yet"
        description="Launch at least one multi-model run in The Arena to populate the interactive Test-Case Heatmap."
        actionLabel="Go to The Arena"
        onAction={() => setActiveNav('arena')}
      />
    );
  }

  const drawerDiff =
    selectedCell && selectedCell.prevOutput
      ? simpleLineDiff(selectedCell.prevOutput, selectedCell.output)
      : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative flex flex-col gap-5"
    >
      {/* HEADER */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] tracking-[0.2em] text-[#19F0FF]">
            MATRIX INSPECTOR // {matrix.rows.length} CASES × {matrix.columns.length} MODEL-VERSIONS
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">TEST-CASE HEATMAP</h1>
            {regressionCount > 0 ? (
              <StatusBadge tone="magenta">{regressionCount} LOW / REGRESSED CELLS</StatusBadge>
            ) : (
              <StatusBadge tone="lime">ALL CELLS NOMINAL</StatusBadge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[10.5px]">
          <span className="text-[#C6FF3D]">■ ≥0.90</span>
          <span className="text-[#19F0FF]">■ 0.80–0.89</span>
          <span className="text-[#FFB020]">■ 0.65–0.79</span>
          <span className="text-[#FF5AA3]">■ &lt;0.65</span>
        </div>
      </div>

      {/* TOOLBAR */}
      <GlassPanel className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <Grid3X3 className="h-4 w-4 text-[#19F0FF]" />
          <select
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
            className="rounded border border-white/15 bg-[#06070C] px-2.5 py-1.5 text-xs text-white"
          >
            {uniqueModels.map((m) => (
              <option key={m} value={m} className="bg-[#0C0D15]">
                {m === 'ALL' ? 'All Models' : m}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyRegressed((v) => !v)}
            className={`rounded border px-3 py-1.5 text-xs font-bold transition-colors ${
              onlyRegressed
                ? 'border-[#FF2E88]/60 bg-[#FF2E88]/18 text-[#FF5AA3]'
                : 'border-white/12 text-[#8B94AD] hover:text-white'
            }`}
          >
            {onlyRegressed ? 'Showing Regressed Rows Only' : 'Highlight Low / Regressed'}
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="text-[#8B94AD]">ZOOM</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            className="rounded border border-white/12 p-1.5 text-[#D7DFEF] hover:border-[#19F0FF]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-bold text-[#19F0FF]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
            className="rounded border border-white/12 p-1.5 text-[#D7DFEF] hover:border-[#19F0FF]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </GlassPanel>

      {/* FLOATING HOVER INSPECTOR BAR */}
      <GlassPanel
        accent={hoveredCell ? (hoveredCell.score < 0.7 ? 'magenta' : 'cyan') : 'none'}
        className="flex min-h-[68px] flex-wrap items-center justify-between gap-3 px-4 py-3 font-mono text-xs"
      >
        {hoveredCell ? (
          <>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-white">
                  {hoveredCell.testCaseName} · {hoveredCell.promptLabel} · {hoveredCell.model}
                </span>
                <StatusBadge tone={hoveredCell.score >= 0.8 ? 'lime' : hoveredCell.score >= 0.65 ? 'amber' : 'magenta'}>
                  SCORE {hoveredCell.score.toFixed(2)}
                  {hoveredCell.prevScore !== null
                    ? ` (${hoveredCell.score - hoveredCell.prevScore >= 0 ? '+' : ''}${(hoveredCell.score - hoveredCell.prevScore).toFixed(2)} vs ${hoveredCell.prevLabel})`
                    : ''}
                </StatusBadge>
              </div>
              <div className="line-clamp-1 text-[11px] text-[#9BA4BC]">
                {hoveredCell.reasoning}
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#19F0FF]">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> {hoveredCell.latencyMs}ms
              </span>
              <span className="inline-flex items-center gap-1 text-[#FFB020]">
                <Coins className="h-3 w-3" /> ${hoveredCell.costUsd.toFixed(5)}
              </span>
              <span className="font-bold text-[#C6FF3D]">CLICK CELL FOR DIFF ↗</span>
            </div>
          </>
        ) : (
          <div className="text-[#68728C]">
            Hover over any cell to inspect judge reasoning, latency, and cost — click any cell to open the full Output Diff Drawer.
          </div>
        )}
      </GlassPanel>

      {/* ZOOMABLE / SCROLLABLE HEATMAP GRID */}
      <GlassPanel className="overflow-auto p-4">
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
            width: `${(100 / zoom).toFixed(1)}%`,
          }}
        >
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: `210px repeat(${visibleColumns.length}, minmax(94px, 1fr))`,
            }}
          >
            {/* Header Row */}
            <div className="flex items-end border-b border-white/10 pb-2 font-mono text-[10px] font-bold tracking-widest text-[#68728C]">
              TEST CASE
            </div>
            {visibleColumns.map((col) => (
              <div
                key={col.colKey}
                className="border-b border-white/10 pb-2 text-center font-mono"
              >
                <div className="text-[10.5px] font-bold text-[#C6FF3D]">{col.promptLabel}</div>
                <div className="truncate text-[9.5px] text-[#8B94AD]">{col.model}</div>
              </div>
            ))}

            {/* Matrix Rows */}
            {visibleRows.map((row) => (
              <div key={row.testCaseId} className="contents">
                <div className="flex items-center truncate pr-2 font-mono text-[11px] text-[#D7DFEF]">
                  {row.testCaseName}
                </div>
                {visibleColumns.map((col) => {
                  const cell = matrix.cells[`${row.testCaseId}::${col.colKey}`];
                  if (!cell) {
                    return (
                      <div
                        key={`${row.testCaseId}::${col.colKey}`}
                        className="flex h-11 items-center justify-center rounded-md border border-white/5 bg-white/[0.02] font-mono text-[10px] text-[#55607B]"
                      >
                        —
                      </div>
                    );
                  }
                  return (
                    <HeatmapCellButton
                      key={cell.resultId}
                      cell={cell}
                      selected={selectedCell?.resultId === cell.resultId}
                      onHover={setHoveredCell}
                      onLeave={() => setHoveredCell(null)}
                      onClick={setSelectedCell}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </GlassPanel>

      {/* SLIDE-IN OUTPUT DIFF DRAWER */}
      <AnimatePresence>
        {selectedCell && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedCell(null)}
            className="fixed inset-0 z-50 flex justify-end bg-[#05060B]/70 backdrop-blur-sm"
          >
            <motion.div
              initial={{ x: 520 }}
              animate={{ x: 0 }}
              exit={{ x: 520 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-xl flex-col gap-4 overflow-y-auto border-l border-[#19F0FF]/45 bg-[#0A0C16]/98 p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <div className="font-mono text-[10px] tracking-[0.2em] text-[#19F0FF]">
                    CELL OUTPUT DIFF INSPECTOR
                  </div>
                  <h2 className="mt-1 font-mono text-lg font-bold text-white">
                    {selectedCell.testCaseName}
                  </h2>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <StatusBadge tone="cyan">
                      {selectedCell.prevLabel
                        ? `${selectedCell.prevLabel} → ${selectedCell.promptLabel}`
                        : selectedCell.promptLabel}
                    </StatusBadge>
                    <StatusBadge tone="muted">{selectedCell.model}</StatusBadge>
                    <StatusBadge tone={selectedCell.score >= 0.8 ? 'lime' : 'magenta'}>
                      SCORE {selectedCell.score.toFixed(2)}
                    </StatusBadge>
                    <button
                      type="button"
                      onClick={() =>
                        feedbackMutation.mutate({
                          runId: selectedCell.runId,
                          resultId: selectedCell.resultId,
                          feedback: cellVote === 'up' ? null : 'up',
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${
                        cellVote === 'up'
                          ? 'border-[#C6FF3D] bg-[#C6FF3D]/20 text-[#C6FF3D]'
                          : 'border-white/15 text-[#8B94AD] hover:text-[#C6FF3D]'
                      }`}
                    >
                      <ThumbsUp className="h-3 w-3" /> Good
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        feedbackMutation.mutate({
                          runId: selectedCell.runId,
                          resultId: selectedCell.resultId,
                          feedback: cellVote === 'down' ? null : 'down',
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${
                        cellVote === 'down'
                          ? 'border-[#FF2E88] bg-[#FF2E88]/20 text-[#FF5AA3]'
                          : 'border-white/15 text-[#8B94AD] hover:text-[#FF5AA3]'
                      }`}
                    >
                      <ThumbsDown className="h-3 w-3" /> Bad
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCell(null)}
                  className="rounded-lg border border-white/15 p-1.5 text-[#8B94AD] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Evaluator pills */}
              <div className="flex flex-col gap-1.5">
                <div className="font-mono text-[10px] font-bold tracking-widest text-[#8B94AD]">
                  EVALUATOR DIAGNOSTICS
                </div>
                {Object.values(selectedCell.scores).map((sc) => (
                  <div
                    key={sc.evaluatorId}
                    className="rounded-lg border border-white/8 bg-[#06070C] px-3 py-2 font-mono text-[11px]"
                  >
                    <div className="flex items-center justify-between">
                      <span className={sc.passed ? 'font-bold text-[#C6FF3D]' : 'font-bold text-[#FF5AA3]'}>
                        {sc.passed ? '✓' : '✗'} {sc.evaluatorName}
                      </span>
                      <span className="text-[#19F0FF]">{(sc.score * 100).toFixed(0)}%</span>
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-[#8B94AD]">{sc.reasoning}</div>
                  </div>
                ))}
              </div>

              {/* Output Diff vs Previous Version */}
              <div className="flex flex-col gap-2">
                <div className="font-mono text-[10px] font-bold tracking-widest text-[#19F0FF]">
                  {drawerDiff
                    ? `OUTPUT DIFF (${selectedCell.prevLabel} vs ${selectedCell.promptLabel})`
                    : `RAW OUTPUT (${selectedCell.promptLabel} — NO PRIOR VERSION)`}
                </div>

                {drawerDiff ? (
                  <div className="rounded-lg border border-white/10 bg-[#05060B] p-3 font-mono text-[11px] leading-relaxed">
                    {drawerDiff.removed.map((line, i) => (
                      <div
                        key={`d-${i}`}
                        className="border-l-2 border-[#FF2E88] bg-[#FF2E88]/15 px-2 py-0.5 text-[#FF8DC0] whitespace-pre-wrap"
                      >
                        - {line}
                      </div>
                    ))}
                    {drawerDiff.added.map((line, i) => (
                      <div
                        key={`a-${i}`}
                        className="border-l-2 border-[#C6FF3D] bg-[#C6FF3D]/12 px-2 py-0.5 text-[#DCFF85] whitespace-pre-wrap"
                      >
                        + {line}
                      </div>
                    ))}
                    {drawerDiff.removed.length === 0 && drawerDiff.added.length === 0 && (
                      <div className="text-[#8B94AD]">Identical output to {selectedCell.prevLabel}.</div>
                    )}
                  </div>
                ) : (
                  <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#05060B] p-3 font-mono text-[11px] text-[#DCE4F7] whitespace-pre-wrap">
                    {selectedCell.output}
                  </pre>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
