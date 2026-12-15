import { useEffect, useRef } from 'react';

export function CyberBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const particles = Array.from({ length: 30 }, (_, i) => ({
      x: (i * 197) % 1600,
      y: (i * 313) % 1000,
      r: 1.1 + (i % 3) * 0.65,
      vx: ((i % 5) - 2) * 0.16,
      vy: -0.14 - (i % 4) * 0.08,
      col: i % 3 === 0 ? '#C6FF3D' : i % 3 === 1 ? '#19F0FF' : '#FF2E88',
    }));

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    let tick = 0;
    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const spacing = 46;
      const ox = reduced ? 0 : (tick * 0.25) % spacing;
      const oy = reduced ? 0 : (tick * 0.16) % spacing;

      ctx.strokeStyle = 'rgba(25, 240, 255, 0.042)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -spacing + ox; x < w; x += spacing) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = -spacing + oy; y < h; y += spacing) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      for (const p of particles) {
        if (!reduced) {
          p.x = (p.x + p.vx + w) % w;
          p.y = (p.y + p.vy + h) % h;
        }
        ctx.globalAlpha = 0.24 + 0.15 * Math.sin(tick * 0.03 + p.x);
        ctx.fillStyle = p.col;
        ctx.beginPath();
        ctx.arc(p.x % w, p.y % h, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!reduced) {
        tick += 1;
        rafId = requestAnimationFrame(render);
      }
    };

    render();

    const onMouseMove = (e: MouseEvent) => {
      if (reduced || !glowRef.current) return;
      glowRef.current.style.transform = `translate3d(${e.clientX - 240}px, ${e.clientY - 240}px, 0)`;
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  return (
    <>
      <div className="cyber-ambient-bg fixed inset-0 -z-30" />
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 -z-20" />
      <div
        ref={glowRef}
        className="pointer-events-none fixed left-0 top-0 -z-10 h-[480px] w-[480px] rounded-full opacity-55 transition-opacity duration-300"
        style={{
          background:
            'radial-gradient(circle, rgba(25,240,255,0.08) 0%, rgba(198,255,61,0.04) 35%, transparent 70%)',
          transform: 'translate3d(-500px, -500px, 0)',
        }}
      />
      <div className="scanlines pointer-events-none fixed inset-0 z-40" />
      <div className="film-grain pointer-events-none fixed inset-0 z-40" />
    </>
  );
}
