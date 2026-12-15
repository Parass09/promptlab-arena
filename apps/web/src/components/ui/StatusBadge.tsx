import type { ReactNode } from 'react';
import clsx from 'clsx';

export type BadgeTone = 'lime' | 'cyan' | 'magenta' | 'amber' | 'muted';

const TONE_CLASSES: Record<BadgeTone, string> = {
  lime: 'text-[#C6FF3D] bg-[#C6FF3D]/12 border-[#C6FF3D]/40',
  cyan: 'text-[#19F0FF] bg-[#19F0FF]/12 border-[#19F0FF]/40',
  magenta: 'text-[#FF5AA3] bg-[#FF2E88]/15 border-[#FF2E88]/50',
  amber: 'text-[#FFB020] bg-[#FFB020]/12 border-[#FFB020]/40',
  muted: 'text-[#9BA4BC] bg-white/[0.05] border-white/15',
};

interface StatusBadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function StatusBadge({ tone = 'cyan', children, className }: StatusBadgeProps) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wider',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
