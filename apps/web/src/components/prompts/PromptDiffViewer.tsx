import { useMemo, useState } from 'react';
import type { PromptVersionDTO } from '@promptlab/shared';
import { StatusBadge } from '../ui/StatusBadge';

interface DiffLine {
  type: 'same' | 'add' | 'del';
  leftNum: number | null;
  rightNum: number | null;
  text: string;
}

function computeLineDiff(leftText: string, rightText: string): DiffLine[] {
  const a = leftText.split('\n');
  const b = rightText.split('\n');
  const m = a.length;
  const n = b.length;

  // Classic LCS DP table
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i]![j] = 1 + dp[i + 1]![j + 1]!;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
      }
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', leftNum: i + 1, rightNum: j + 1, text: a[i]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      out.push({ type: 'del', leftNum: i + 1, rightNum: null, text: a[i]! });
      i++;
    } else {
      out.push({ type: 'add', leftNum: null, rightNum: j + 1, text: b[j]! });
      j++;
    }
  }
  while (i < m) {
    out.push({ type: 'del', leftNum: i + 1, rightNum: null, text: a[i]! });
    i++;
  }
  while (j < n) {
    out.push({ type: 'add', leftNum: null, rightNum: j + 1, text: b[j]! });
    j++;
  }
  return out;
}

function renderWithVarHighlight(text: string) {
  const parts = text.split(/(\{\{\s*[a-zA-Z_][a-zA-Z0-9_.-]*\s*\}\})/g);
  return parts.map((part, idx) =>
    part.startsWith('{{') && part.endsWith('}}') ? (
      <span
        key={idx}
        className="rounded border border-[#19F0FF]/45 bg-[#19F0FF]/15 px-1 font-bold text-[#19F0FF]"
      >
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

interface PromptDiffViewerProps {
  left: PromptVersionDTO;
  right: PromptVersionDTO;
}

export function PromptDiffViewer({ left, right }: PromptDiffViewerProps) {
  const [viewMode, setViewMode] = useState<'split' | 'unified'>('split');

  const combinedLeft = `// SYSTEM PROMPT\n${left.systemPrompt || '(empty)'}\n\n// USER TEMPLATE\n${left.template}`;
  const combinedRight = `// SYSTEM PROMPT\n${right.systemPrompt || '(empty)'}\n\n// USER TEMPLATE\n${right.template}`;

  const diffLines = useMemo(
    () => computeLineDiff(combinedLeft, combinedRight),
    [combinedLeft, combinedRight],
  );

  const addedCount = diffLines.filter((l) => l.type === 'add').length;
  const removedCount = diffLines.filter((l) => l.type === 'del').length;

  const configChanged =
    left.modelConfig.provider !== right.modelConfig.provider ||
    left.modelConfig.model !== right.modelConfig.model ||
    left.modelConfig.temperature !== right.modelConfig.temperature ||
    left.modelConfig.maxTokens !== right.modelConfig.maxTokens;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <StatusBadge tone="magenta">-{removedCount} LINES</StatusBadge>
          <StatusBadge tone="lime">+{addedCount} LINES</StatusBadge>
          {configChanged && <StatusBadge tone="amber">MODEL CONFIG CHANGED</StatusBadge>}
        </div>

        <div className="flex rounded-lg border border-white/12 bg-[#06070C] p-0.5 font-mono text-[10.5px]">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`rounded px-2.5 py-1 uppercase transition-colors ${
              viewMode === 'split' ? 'bg-[#19F0FF]/20 text-[#19F0FF]' : 'text-[#8B94AD]'
            }`}
          >
            Split
          </button>
          <button
            type="button"
            onClick={() => setViewMode('unified')}
            className={`rounded px-2.5 py-1 uppercase transition-colors ${
              viewMode === 'unified' ? 'bg-[#19F0FF]/20 text-[#19F0FF]' : 'text-[#8B94AD]'
            }`}
          >
            Unified
          </button>
        </div>
      </div>

      {/* Model Config Comparison Strip */}
      <div className="grid grid-cols-1 gap-2 rounded-lg border border-white/10 bg-[#06070C]/85 p-3 font-mono text-[11px] md:grid-cols-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2 md:border-b-0 md:border-r md:pb-0 md:pr-3">
          <span className="font-bold text-[#FF5AA3]">{left.label} · BASE</span>
          <span className="text-[#8B94AD]">
            {left.modelConfig.provider}/{left.modelConfig.model} · temp {left.modelConfig.temperature}{' '}
            · max {left.modelConfig.maxTokens}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 md:pl-1">
          <span className="font-bold text-[#C6FF3D]">{right.label} · TARGET</span>
          <span className="text-[#D7DFEF]">
            {right.modelConfig.provider}/{right.modelConfig.model} · temp{' '}
            {right.modelConfig.temperature} · max {right.modelConfig.maxTokens}
          </span>
        </div>
      </div>

      {/* Diff Code Area */}
      {viewMode === 'unified' ? (
        <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#05060B] font-mono text-xs leading-relaxed">
          {diffLines.map((line, idx) => (
            <div
              key={idx}
              className={`flex border-l-2 px-3 py-0.5 whitespace-pre-wrap ${
                line.type === 'add'
                  ? 'border-[#C6FF3D] bg-[#C6FF3D]/10 text-[#DCFF85]'
                  : line.type === 'del'
                    ? 'border-[#FF2E88] bg-[#FF2E88]/12 text-[#FF8DC0]'
                    : 'border-transparent text-[#9BA4BC]'
              }`}
            >
              <span className="w-8 shrink-0 select-none text-[10px] text-[#55607B]">
                {line.leftNum ?? ''}
              </span>
              <span className="w-8 shrink-0 select-none text-[10px] text-[#55607B]">
                {line.rightNum ?? ''}
              </span>
              <span className="w-4 shrink-0 select-none font-bold">
                {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
              </span>
              <span className="flex-1">{renderWithVarHighlight(line.text || ' ')}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#05060B] font-mono text-xs leading-relaxed">
            <div className="border-b border-white/10 px-3 py-1.5 text-[10.5px] text-[#FF5AA3]">
              {left.label} — &quot;{left.commitMessage}&quot;
            </div>
            {diffLines
              .filter((l) => l.type !== 'add')
              .map((line, idx) => (
                <div
                  key={idx}
                  className={`flex border-l-2 px-3 py-0.5 whitespace-pre-wrap ${
                    line.type === 'del'
                      ? 'border-[#FF2E88] bg-[#FF2E88]/14 text-[#FF8DC0]'
                      : 'border-transparent text-[#9BA4BC]'
                  }`}
                >
                  <span className="w-7 shrink-0 select-none text-[10px] text-[#55607B]">
                    {line.leftNum ?? ''}
                  </span>
                  <span className="w-4 shrink-0 select-none font-bold">
                    {line.type === 'del' ? '-' : ' '}
                  </span>
                  <span className="flex-1">{renderWithVarHighlight(line.text || ' ')}</span>
                </div>
              ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#C6FF3D]/25 bg-[#05060B] font-mono text-xs leading-relaxed">
            <div className="border-b border-white/10 px-3 py-1.5 text-[10.5px] text-[#C6FF3D]">
              {right.label} — &quot;{right.commitMessage}&quot;
            </div>
            {diffLines
              .filter((l) => l.type !== 'del')
              .map((line, idx) => (
                <div
                  key={idx}
                  className={`flex border-l-2 px-3 py-0.5 whitespace-pre-wrap ${
                    line.type === 'add'
                      ? 'border-[#C6FF3D] bg-[#C6FF3D]/12 text-[#DCFF85]'
                      : 'border-transparent text-[#9BA4BC]'
                  }`}
                >
                  <span className="w-7 shrink-0 select-none text-[10px] text-[#55607B]">
                    {line.rightNum ?? ''}
                  </span>
                  <span className="w-4 shrink-0 select-none font-bold">
                    {line.type === 'add' ? '+' : ' '}
                  </span>
                  <span className="flex-1">{renderWithVarHighlight(line.text || ' ')}</span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
