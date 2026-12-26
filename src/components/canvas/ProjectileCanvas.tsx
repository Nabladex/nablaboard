import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProjectileMetrics, ProjectileSample } from '../../engine/projectile';
import type { ThemeMode } from '../../store/useAppStore';
import {
  computeNiceTicks,
  computeWorldBounds,
  createViewport,
  worldToCanvasX,
  worldToCanvasY,
  type Viewport,
} from './viewport';
import {
  computeMaxSpeed,
  findLastSampleIndexAtOrBefore,
  findPeakSample,
  projectProjectileSamples,
  syncCanvasDimensions,
  traceProjectedPath,
} from './trajectoryBuffers';

export interface ProjectileCanvasProps {
  samples: readonly ProjectileSample[];
  idealSamples?: readonly ProjectileSample[];
  metrics: ProjectileMetrics;
  currentTime: number;
  y0: number;
  dragCoeff: number;
  theme: ThemeMode;
  showVelocityVectors?: boolean;
  showPeakMarker?: boolean;
  showIdealTrajectory?: boolean;
  className?: string;
}

interface CanvasPalette {
  surface: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSecondary: string;
  border: string;
  gridMajor: string;
  gridMinor: string;
}

const FALLBACK_PALETTES: Record<ThemeMode, CanvasPalette> = {
  paper: {
    surface: '#ffffff',
    text: '#1e252b',
    textMuted: '#52606d',
    accent: '#1d4ed8',
    accentSecondary: '#b91c1c',
    border: '#d4dce4',
    gridMajor: 'rgba(29, 78, 216, 0.14)',
    gridMinor: 'rgba(29, 78, 216, 0.06)',
  },
  chalkboard: {
    surface: '#1d2724',
    text: '#f0ede4',
    textMuted: '#a6b0aa',
    accent: '#f2d16b',
    accentSecondary: '#7dd3d8',
    border: '#2e3d38',
    gridMajor: 'rgba(240, 237, 228, 0.11)',
    gridMinor: 'rgba(240, 237, 228, 0.05)',
  },
};

function readCanvasPalette(theme: ThemeMode): CanvasPalette {
  const fallback = FALLBACK_PALETTES[theme];
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const styles = window.getComputedStyle(document.documentElement);
  const pick = (name: string, fb: string): string => {
    const val = styles.getPropertyValue(name).trim();
    return val || fb;
  };
  return {
    surface: pick('--nb-surface', fallback.surface),
    text: pick('--nb-text', fallback.text),
    textMuted: pick('--nb-text-muted', fallback.textMuted),
    accent: pick('--nb-accent', fallback.accent),
    accentSecondary: pick('--nb-accent-secondary', fallback.accentSecondary),
    border: pick('--nb-border', fallback.border),
    gridMajor: pick('--nb-grid-major', fallback.gridMajor),
    gridMinor: pick('--nb-grid-minor', fallback.gridMinor),
  };
}

/**
 * Linearly interpolates a precomputed simulation sample at time `t`.
 * Does not recompute any physics equations.
 */
function interpolateSample(
  samples: readonly ProjectileSample[],
  time: number,
): ProjectileSample | null {
  if (samples.length === 0) {
    return null;
  }
  if (samples.length === 1 || time <= samples[0].t) {
    return samples[0];
  }
  const last = samples[samples.length - 1];
  if (time >= last.t) {
    return last;
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= time) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = samples[lo];
  const b = samples[hi];
  const dt = b.t - a.t;
  const alpha = dt > 1e-12 ? (time - a.t) / dt : 0;

  return {
    t: time,
    x: a.x + alpha * (b.x - a.x),
    y: a.y + alpha * (b.y - a.y),
    vx: a.vx + alpha * (b.vx - a.vx),
    vy: a.vy + alpha * (b.vy - a.vy),
    speed: a.speed + alpha * (b.speed - a.speed),
    ax: a.ax + alpha * (b.ax - a.ax),
    ay: a.ay + alpha * (b.ay - a.ay),
  };
}

function formatTickLabel(value: number): string {
  if (Math.abs(value) < 1e-9) {
    return '0';
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(Math.abs(value) < 10 ? 1 : 0);
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 2,
  label?: string,
  labelOffsetX = 6,
  labelOffsetY = -6,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length < 4) {
    return;
  }

  const headLength = Math.min(9, Math.max(5, length * 0.25));
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle - Math.PI / 6),
    y2 - headLength * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    x2 - headLength * Math.cos(angle + Math.PI / 6),
    y2 - headLength * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();

  if (label) {
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, x2 + labelOffsetX, y2 + labelOffsetY);
  }

  ctx.restore();
}

function drawAxesAndGrid(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  palette: CanvasPalette,
) {
  const { margins, width, height, bounds } = viewport;
  const xTicks = computeNiceTicks(bounds.minX, bounds.maxX, 7);
  const yTicks = computeNiceTicks(bounds.minY, bounds.maxY, 5);

  const originPx = worldToCanvasX(viewport, 0);
  const originPy = worldToCanvasY(viewport, 0);
  const axisBottom = height - margins.bottom;
  const axisRight = width - margins.right;
  const axisTop = margins.top;
  const axisLeft = margins.left;

  // Grid lines
  ctx.save();
  ctx.strokeStyle = palette.gridMajor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const tx of xTicks) {
    const px = worldToCanvasX(viewport, tx);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.moveTo(px, axisTop);
    ctx.lineTo(px, axisBottom);
  }
  for (const ty of yTicks) {
    const py = worldToCanvasY(viewport, ty);
    if (py < axisTop - 1 || py > axisBottom + 1) continue;
    ctx.moveTo(axisLeft, py);
    ctx.lineTo(axisRight, py);
  }
  ctx.stroke();
  ctx.restore();

  // Axes lines
  ctx.save();
  ctx.strokeStyle = palette.textMuted;
  ctx.lineWidth = 1.5;

  // X axis (y = 0)
  ctx.beginPath();
  ctx.moveTo(axisLeft, originPy);
  ctx.lineTo(axisRight + 10, originPy);
  ctx.stroke();

  // Y axis (x = 0)
  ctx.beginPath();
  ctx.moveTo(originPx, axisBottom);
  ctx.lineTo(originPx, axisTop - 10);
  ctx.stroke();

  // Axis arrowheads
  ctx.fillStyle = palette.textMuted;
  ctx.beginPath();
  ctx.moveTo(axisRight + 12, originPy);
  ctx.lineTo(axisRight + 5, originPy - 3.5);
  ctx.lineTo(axisRight + 5, originPy + 3.5);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(originPx, axisTop - 12);
  ctx.lineTo(originPx - 3.5, axisTop - 5);
  ctx.lineTo(originPx + 3.5, axisTop - 5);
  ctx.closePath();
  ctx.fill();

  // Ticks and numeric labels
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = palette.textMuted;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tx of xTicks) {
    const px = worldToCanvasX(viewport, tx);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.beginPath();
    ctx.moveTo(px, originPy - 3);
    ctx.lineTo(px, originPy + 4);
    ctx.stroke();
    ctx.fillText(formatTickLabel(tx), px, originPy + 7);
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const ty of yTicks) {
    if (Math.abs(ty) < 1e-9) continue;
    const py = worldToCanvasY(viewport, ty);
    if (py < axisTop - 1 || py > axisBottom + 1) continue;
    ctx.beginPath();
    ctx.moveTo(originPx - 4, py);
    ctx.lineTo(originPx + 3, py);
    ctx.stroke();
    ctx.fillText(formatTickLabel(ty), originPx - 8, py);
  }

  // Axis titles with units
  ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('x (m)', axisRight + 10, originPy - 8);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('y (m)', originPx + 9, axisTop - 12);

  ctx.restore();
}

export function ProjectileCanvas({
  samples,
  idealSamples = [],
  metrics,
  currentTime,
  y0,
  dragCoeff,
  theme,
  showVelocityVectors = true,
  showPeakMarker = true,
  showIdealTrajectory = true,
  className = '',
}: ProjectileCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 720,
    height: 400,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const updateSize = (w: number, h: number) => {
      if (w > 0 && h > 0) {
        setSize((prev) =>
          Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1
            ? prev
            : { width: Math.floor(w), height: Math.floor(h) },
        );
      }
    };

    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      updateSize(rect.width, rect.height);
    }

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        updateSize(width, height);
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const palette = useMemo(() => readCanvasPalette(theme), [theme]);

  const viewport = useMemo(() => {
    const allPoints =
      showIdealTrajectory && dragCoeff > 0 && idealSamples.length > 0
        ? [...samples, ...idealSamples]
        : samples;
    const bounds = computeWorldBounds(allPoints, 0.14, 12);
    return createViewport(size.width, size.height, bounds, undefined, true);
  }, [samples, idealSamples, showIdealTrajectory, dragCoeff, size.width, size.height]);

  const peakSample = useMemo(() => findPeakSample(samples), [samples]);
  const maxSpeed = useMemo(() => computeMaxSpeed(samples), [samples]);

  const projectedSamples = useMemo(
    () => projectProjectileSamples(samples, viewport),
    [samples, viewport],
  );

  const projectedIdealSamples = useMemo(
    () =>
      showIdealTrajectory && dragCoeff > 0 && idealSamples.length > 1
        ? projectProjectileSamples(idealSamples, viewport)
        : null,
    [idealSamples, showIdealTrajectory, dragCoeff, viewport],
  );

  // Static background layer: grid, axes, launch elevation, ideal curve, faint full path, peak marker
  useLayoutEffect(() => {
    const canvas = staticCanvasRef.current;
    if (!canvas) {
      return;
    }

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) {
      return;
    }

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    syncCanvasDimensions(canvas, size.width, size.height, dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    // Draw grid and cartesian axes
    drawAxesAndGrid(ctx, viewport, palette);

    // Draw launch height elevation line if y0 > 0
    if (y0 > 0) {
      const basePx = worldToCanvasX(viewport, 0);
      const basePy = worldToCanvasY(viewport, 0);
      const startPy = worldToCanvasY(viewport, y0);
      ctx.save();
      ctx.strokeStyle = palette.textMuted;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(basePx, basePy);
      ctx.lineTo(basePx, startPy);
      ctx.stroke();
      ctx.restore();
    }

    // Draw dashed ideal trajectory when drag is active
    if (projectedIdealSamples && projectedIdealSamples.length >= 4) {
      ctx.save();
      ctx.strokeStyle = palette.accentSecondary;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.85;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      traceProjectedPath(ctx, projectedIdealSamples, projectedIdealSamples.length >> 1);
      ctx.stroke();
      ctx.restore();
    }

    // Draw subtle full path preview of real trajectory
    if (samples.length > 1) {
      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 2;
      ctx.beginPath();
      traceProjectedPath(ctx, projectedSamples, samples.length);
      ctx.stroke();
      ctx.restore();
    }

    // Optional peak height marker
    if (showPeakMarker && metrics.maxHeight > y0 + 0.05 && peakSample) {
      const peakPx = worldToCanvasX(viewport, peakSample.x);
      const peakPy = worldToCanvasY(viewport, peakSample.y);
      const groundPy = worldToCanvasY(viewport, 0);

      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(peakPx, peakPy);
      ctx.lineTo(peakPx, groundPy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      ctx.fillStyle = palette.surface;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(peakPx, peakPy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = palette.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`Hmax ${metrics.maxHeight.toFixed(1)} m`, peakPx, peakPy - 8);
      ctx.restore();
    }
  }, [
    size,
    viewport,
    palette,
    samples.length,
    projectedSamples,
    projectedIdealSamples,
    peakSample,
    metrics.maxHeight,
    y0,
    showPeakMarker,
  ]);

  // Dynamic foreground layer: active trail up to currentTime, velocity vectors, projectile marker
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) {
      return;
    }

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    syncCanvasDimensions(canvas, size.width, size.height, dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    const currentSample = interpolateSample(samples, currentTime);
    if (!currentSample) {
      return;
    }

    const curPx = worldToCanvasX(viewport, currentSample.x);
    const curPy = worldToCanvasY(viewport, currentSample.y);

    // Draw solid trajectory up to currentTime using binary search + pre-projected buffer
    if (samples.length > 1) {
      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      const lastIdx = findLastSampleIndexAtOrBefore(samples, currentTime);
      const started = traceProjectedPath(ctx, projectedSamples, lastIdx + 1);
      if (!started) {
        ctx.moveTo(curPx, curPy);
      } else {
        ctx.lineTo(curPx, curPy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw optional velocity vectors
    if (showVelocityVectors && currentSample.speed > 0.1) {
      const vecScale = 58 / Math.max(maxSpeed, 1);
      const vxPx = currentSample.vx * vecScale;
      const vyPx = -currentSample.vy * vecScale;

      drawArrow(ctx, curPx, curPy, curPx + vxPx, curPy, palette.accentSecondary, 1.75, 'vx', 5, 0);
      drawArrow(
        ctx,
        curPx,
        curPy,
        curPx,
        curPy + vyPx,
        palette.accentSecondary,
        1.75,
        'vy',
        6,
        vyPx < 0 ? -4 : 6,
      );
      drawArrow(ctx, curPx, curPy, curPx + vxPx, curPy + vyPx, palette.text, 2.25, 'v', 6, -6);
    }

    // Projectile halo + body
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.arc(curPx, curPy, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.accent;
    ctx.strokeStyle = palette.surface;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(curPx, curPy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [
    size,
    viewport,
    palette,
    samples,
    projectedSamples,
    maxSpeed,
    currentTime,
    showVelocityVectors,
  ]);

  return (
    <div
      ref={containerRef}
      className={`nb-theme-transition relative min-h-72 w-full flex-1 overflow-hidden rounded-2xl border ${className}`}
      style={{
        backgroundColor: 'var(--nb-surface)',
        borderColor: 'var(--nb-border)',
        boxShadow: 'var(--nb-shadow)',
      }}
    >
      <canvas
        ref={staticCanvasRef}
        aria-hidden="true"
        className="pointer-events-none block h-full w-full"
      />
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Grafico interattivo della traiettoria del moto parabolico"
        className="absolute inset-0 block h-full w-full"
      />
      {/* Legend overlay */}
      <div
        className="pointer-events-none absolute top-3 right-3 flex flex-wrap items-center gap-3 rounded-lg border px-2.5 py-1.5 font-mono text-[10px]"
        style={{
          backgroundColor: 'var(--nb-surface-muted)',
          borderColor: 'var(--nb-border)',
          color: 'var(--nb-text-muted)',
        }}
      >
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-3.5 rounded-full"
            style={{ backgroundColor: 'var(--nb-accent)' }}
          />
          {dragCoeff > 0 ? 'Reale (con attrito)' : 'Traiettoria'}
        </span>
        {showIdealTrajectory && dragCoeff > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0 w-3.5 border-t-2 border-dashed"
              style={{ borderColor: 'var(--nb-accent-secondary)' }}
            />
            Ideale (k = 0)
          </span>
        ) : null}
      </div>
    </div>
  );
}
