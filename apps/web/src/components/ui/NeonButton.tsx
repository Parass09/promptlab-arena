import { useRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import clsx from 'clsx';
import { Loader2 } from 'lucide-react';

type Variant = 'lime' | 'cyan' | 'magenta' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

interface NeonButtonProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'onAnimationStart' | 'onDrag' | 'onDragStart' | 'onDragEnd' | 'style'
  > {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  magnetic?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  lime: 'bg-[#C6FF3D] text-[#07070B] font-bold hover:brightness-110 shadow-[0_0_20px_rgba(198,255,61,0.32)] border border-[#C6FF3D]',
  cyan: 'bg-[#19F0FF]/15 text-[#19F0FF] hover:bg-[#19F0FF]/25 border border-[#19F0FF]/50 shadow-[0_0_16px_rgba(25,240,255,0.18)]',
  magenta:
    'bg-[#FF2E88]/15 text-[#FF5AA3] hover:bg-[#FF2E88]/25 border border-[#FF2E88]/50 shadow-[0_0_16px_rgba(255,46,136,0.2)]',
  ghost:
    'bg-white/[0.04] text-[#D7DFEF] hover:bg-white/[0.08] border border-white/12 hover:border-white/25',
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-md',
  md: 'px-4 py-2.5 text-xs tracking-wider gap-2 rounded-lg',
  lg: 'px-5 py-3 text-sm tracking-wider gap-2 rounded-lg',
};

export function NeonButton({
  variant = 'lime',
  size = 'md',
  loading = false,
  magnetic = true,
  className,
  disabled,
  children,
  onMouseMove,
  onMouseLeave,
  ...rest
}: NeonButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 320, damping: 22 });
  const sy = useSpring(my, { stiffness: 320, damping: 22 });

  const handleMove = (e: MouseEvent<HTMLButtonElement>) => {
    if (magnetic && !disabled && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      mx.set(((e.clientX - rect.left) / rect.width - 0.5) * 7);
      my.set(((e.clientY - rect.top) / rect.height - 0.5) * 5);
    }
    onMouseMove?.(e);
  };

  const handleLeave = (e: MouseEvent<HTMLButtonElement>) => {
    mx.set(0);
    my.set(0);
    onMouseLeave?.(e);
  };

  return (
    <motion.button
      ref={ref}
      style={{ x: sx, y: sy }}
      whileTap={{ scale: 0.97 }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center font-mono uppercase transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#19F0FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070B] disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </motion.button>
  );
}
