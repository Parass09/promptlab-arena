import type { PromptVersionDTO, ScoreTrendPointDTO } from '@promptlab/shared';
import { GlassPanel } from '../ui/GlassPanel';

interface PromptTimelineGraphProps {
  promptSlug: string;
  versions: PromptVersionDTO[];
  scoreTrend: ScoreTrendPointDTO[];
  selectedA: number;
  selectedB: number;
  onSelectNode: (version: number) => void;
}

export function PromptTimelineGraph({
  promptSlug,
  versions,
  scoreTrend,
  selectedA,
  selectedB,
  onSelectNode,
}: PromptTimelineGraphProps) {
  // Latest score per version for this prompt
  const scoreByVer = new Map<number, number>();
  for (const pt of scoreTrend) {
    if (pt.promptSlug === promptSlug) {
      scoreByVer.set(pt.promptVersion, pt.avgScore);
    }
  }

  const width = Math.max(640, versions.length * 210);
  const startX = 95;
  const stepX = versions.length > 1 ? (width - 190) / (versions.length - 1) : 0;

  const nodes = versions.map((v, idx) => {
    const score = scoreByVer.get(v.version) ?? null;
    const prevScore = idx > 0 ? (scoreByVer.get(versions[idx - 1]!.version) ?? null) : null;
    const delta = score !== null && prevScore !== null ? score - prevScore : null;
    const x = startX + idx * stepX;
    const y = delta !== null && delta < -0.02 ? 46 : 70;
    return { v, score, delta, x, y };
  });

  const pathD = nodes
    .map((n, i) => {
      if (i === 0) return `M ${n.x} ${n.y}`;
      const prev = nodes[i - 1]!;
      const midX = (prev.x + n.x) / 2;
      return `C ${midX} ${prev.y}, ${midX} ${n.y}, ${n.x} ${n.y}`;
    })
    .join(' ');

  return (
    <GlassPanel className="overflow-x-auto px-5 py-3.5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
        <span className="font-bold tracking-widest text-[#19F0FF]">
          PROMPT GIT-GRAPH TIMELINE (CLICK TWO NODES TO DIFF)
        </span>
        <span className="text-[#8B94AD]">
          DIFF SELECTION: <strong className="text-[#FF5AA3]">v{selectedA} [A]</strong> ↔{' '}
          <strong className="text-[#C6FF3D]">v{selectedB} [B]</strong>
        </span>
      </div>

      <svg viewBox={`0 0 ${width} 126`} className="h-[118px] w-full min-w-[560px]">
        <defs>
          <linearGradient id="ptlGrad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={width} y2="0">
            <stop offset="0%" stopColor="#FFB020" />
            <stop offset="45%" stopColor="#19F0FF" />
            <stop offset="100%" stopColor="#C6FF3D" />
          </linearGradient>
        </defs>

        {nodes.length > 1 && (
          <path
            d={pathD}
            fill="none"
            stroke="url(#ptlGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.85"
          />
        )}

        {nodes.map(({ v, score, delta, x, y }) => {
          const isA = v.version === selectedA;
          const isB = v.version === selectedB;
          const col =
            isB
              ? '#C6FF3D'
              : isA
                ? '#FF2E88'
                : delta !== null && delta < -0.02
                  ? '#FF2E88'
                  : '#19F0FF';

          return (
            <g
              key={v.version}
              transform={`translate(${x},${y})`}
              className="cursor-pointer"
              onClick={() => onSelectNode(v.version)}
            >
              {(isA || isB) && (
                <circle
                  r="19"
                  fill={isB ? 'rgba(198,255,61,0.16)' : 'rgba(255,46,136,0.16)'}
                  stroke={col}
                  strokeWidth="1.5"
                  strokeDasharray={isA ? '4 3' : undefined}
                />
              )}
              <circle
                r="11"
                fill={isB ? '#C6FF3D' : '#0B0D16'}
                stroke={col}
                strokeWidth="3"
              />
              <text
                y="-22"
                textAnchor="middle"
                fill={isA || isB ? col : '#F4F7FF'}
                fontFamily="JetBrains Mono, monospace"
                fontSize="11.5"
                fontWeight="700"
              >
                {v.label}
                {isA ? ' [A]' : isB ? ' [B]' : ''}
              </text>
              <text
                y="29"
                textAnchor="middle"
                fill={
                  delta !== null && delta > 0.01
                    ? '#C6FF3D'
                    : delta !== null && delta < -0.01
                      ? '#FF5AA3'
                      : '#9BA4BC'
                }
                fontFamily="JetBrains Mono, monospace"
                fontSize="10.5"
                fontWeight="700"
              >
                {score !== null
                  ? `${(score * 5).toFixed(2)}${delta !== null ? ` (${delta >= 0 ? '+' : ''}${(delta * 5).toFixed(2)})` : ''}`
                  : 'untested'}
              </text>
              <text
                y="44"
                textAnchor="middle"
                fill="#68728C"
                fontFamily="JetBrains Mono, monospace"
                fontSize="9"
              >
                {v.commitMessage.slice(0, 22)}
              </text>
            </g>
          );
        })}
      </svg>
    </GlassPanel>
  );
}
