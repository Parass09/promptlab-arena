import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Radio } from 'lucide-react';
import { GlassPanel } from './GlassPanel';
import { NeonButton } from './NeonButton';

export function TerminalBootLoader({ label = 'INITIALIZING TELEMETRY...' }: { label?: string }) {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 p-8 font-mono">
      <div className="relative flex h-14 w-14 items-center justify-center rounded-xl border border-[#C6FF3D]/50 bg-[#C6FF3D]/10 shadow-glow-lime">
        <span className="text-lg font-extrabold text-[#C6FF3D]">PL</span>
        <span className="absolute inset-0 animate-ping rounded-xl border border-[#C6FF3D]/30" />
      </div>
      <div className="text-xs tracking-[0.22em] text-[#19F0FF]">{label}</div>
      <div className="h-1 w-56 overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="h-full bg-gradient-to-r from-[#19F0FF] via-[#C6FF3D] to-[#19F0FF]"
          initial={{ x: '-100%' }}
          animate={{ x: '100%' }}
          transition={{ repeat: Infinity, duration: 1.25, ease: 'linear' }}
        />
      </div>
    </div>
  );
}

export function EmptyState({
  code = 'NO SIGNAL // 0 RECORDS',
  title,
  description,
  actionLabel,
  onAction,
}: {
  code?: string;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <GlassPanel accent="cyan" className="flex flex-col items-center justify-center px-8 py-14 text-center">
      <div className="animate-glitch mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#19F0FF]/40 bg-[#19F0FF]/10 text-[#19F0FF]">
        <Radio className="h-5 w-5" />
      </div>
      <div className="font-mono text-[10.5px] tracking-[0.22em] text-[#FF5AA3]">{code}</div>
      <h3 className="mt-2 text-lg font-bold tracking-tight text-[#F4F7FF]">{title}</h3>
      <p className="mt-1.5 max-w-md font-mono text-xs leading-relaxed text-[#8B94AD]">
        {description}
      </p>
      {actionLabel && onAction && (
        <NeonButton variant="lime" className="mt-6" onClick={onAction}>
          {actionLabel}
        </NeonButton>
      )}
    </GlassPanel>
  );
}

export function AnimatedCounter({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className,
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 680;
    let raf = 0;

    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(value * eased);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  const formatted =
    decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString();

  return (
    <span className={className}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
