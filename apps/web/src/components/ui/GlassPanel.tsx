import type { ReactNode } from 'react';
import clsx from 'clsx';

type Accent = 'none' | 'lime' | 'cyan' | 'magenta' | 'amber';

interface GlassPanelProps {
  children: ReactNode;
  className?: string;
  accent?: Accent;
  glow?: boolean;
}

const ACCENT_BORDER: Record<Accent, string> = {
  none: 'border-white/10',
  lime: 'border-[#C6FF3D]/40',
  cyan: 'border-[#19F0FF]/40',
  magenta: 'border-[#FF2E88]/45',
  amber: 'border-[#FFB020]/40',
};

const ACCENT_GLOW: Record<Accent, string> = {
  none: '',
  lime: 'shadow-glow-lime',
  cyan: 'shadow-glow-cyan',
  magenta: 'shadow-glow-magenta',
  amber: 'shadow-glow-amber',
};

export function GlassPanel({
  children,
  className,
  accent = 'none',
  glow = false,
}: GlassPanelProps) {
  return (
    <div
      className={clsx(
        'glass-panel rounded-xl border transition-colors duration-200',
        ACCENT_BORDER[accent],
        glow && ACCENT_GLOW[accent],
        className,
      )}
    >
      {children}
    </div>
  );
}
