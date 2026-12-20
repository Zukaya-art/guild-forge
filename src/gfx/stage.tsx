// ===== ピクセルステージ: 低解像度キャンバスを整数倍で拡大表示し、共有ループで描画 =====
import { useEffect, useRef } from 'react';

export interface StageInfo {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  t: number; // 秒 (performance.now基準)
  now: number; // Date.now()
  dt: number;
}

type DrawFn = (s: StageInfo) => void;

// ---- 共有アニメーションループ (~30fps、非表示時停止) ----
const drawers = new Set<() => void>();
let raf = 0;
let last = 0;
function loop(ts: number) {
  raf = requestAnimationFrame(loop);
  if (ts - last < 32) return;
  last = ts;
  for (const d of drawers) d();
}
function register(d: () => void) {
  drawers.add(d);
  if (!raf) raf = requestAnimationFrame(loop);
  return () => {
    drawers.delete(d);
    if (drawers.size === 0 && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}

export const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function PixelStage({
  height,
  targetWidth = 200,
  draw,
  onTap,
  className,
  label,
  testId,
}: {
  height: number;
  targetWidth?: number;
  draw: DrawFn;
  onTap?: (x: number, y: number) => void;
  className?: string;
  label?: string;
  testId?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const geo = useRef({ W: targetWidth, scale: 2 });

  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    let visible = true;
    const resize = () => {
      const cw = el.clientWidth || targetWidth * 2;
      const scale = Math.max(1, Math.round(cw / targetWidth));
      const W = Math.ceil(cw / scale);
      geo.current = { W, scale };
      cv.width = W;
      cv.height = height;
      cv.style.width = `${W * scale}px`;
      cv.style.height = `${height * scale}px`;
      el.style.height = `${height * scale}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; });
    io.observe(el);
    const start = performance.now();
    let prev = start;
    const tick = () => {
      if (!visible || document.hidden) return;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      const p = performance.now();
      drawRef.current({ ctx, W: geo.current.W, H: height, t: (p - start) / 1000, now: Date.now(), dt: Math.min(0.1, (p - prev) / 1000) });
      prev = p;
    };
    tick();
    const off = reducedMotion() ? () => undefined : register(tick);
    const slow = reducedMotion() ? window.setInterval(tick, 1000) : 0;
    return () => {
      off();
      if (slow) window.clearInterval(slow);
      ro.disconnect();
      io.disconnect();
    };
  }, [height, targetWidth]);

  return (
    <div ref={wrap} className={`stage ${className ?? ''}`} data-testid={testId}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        onPointerUp={(e) => {
          if (!onTap) return;
          const r = e.currentTarget.getBoundingClientRect();
          const { scale } = geo.current;
          onTap((e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
        }}
      />
    </div>
  );
}
