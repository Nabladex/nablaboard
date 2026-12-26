import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectileMetrics, ProjectileSample } from '../../engine/projectile';
import type { ThemeMode } from '../../store/useAppStore';
import {
  computeNiceTicks,
  computeWorldBounds,
  createViewport,
  worldToCanvas,
  type Viewport,
} from './viewport';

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
    accentSecondary: '#e05246',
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

function findPeakSample(samples: readonly ProjectileSample[]): ProjectileSample | null {
  if (samples.length === 0) {
    return null;
  }
  let peak = samples[0];
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].y > peak.y) {
      peak = samples[i];
    }
  }
  return peak;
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

  const origin = worldToCanvas(viewport, 0, 0);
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
    const { px } = worldToCanvas(viewport, tx, 0);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.moveTo(px, axisTop);
    ctx.lineTo(px, axisBottom);
  }
  for (const ty of yTicks) {
    const { py } = worldToCanvas(viewport, 0, ty);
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
  ctx.moveTo(axisLeft, origin.py);
  ctx.lineTo(axisRight + 10, origin.py);
  ctx.stroke();

  // Y axis (x = 0)
  ctx.beginPath();
  ctx.moveTo(origin.px, axisBottom);
  ctx.lineTo(origin.px, axisTop - 10);
  ctx.stroke();

  // Axis arrowheads
  ctx.fillStyle = palette.textMuted;
  ctx.beginPath();
  ctx.moveTo(axisRight + 12, origin.py);
  ctx.lineTo(axisRight + 5, origin.py - 3.5);
  ctx.lineTo(axisRight + 5, origin.py + 3.5);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(origin.px, axisTop - 12);
  ctx.lineTo(origin.px - 3.5, axisTop - 5);
  ctx.lineTo(origin.px + 3.5, axisTop - 5);
  ctx.closePath();
  ctx.fill();

  // Ticks and numeric labels
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = palette.textMuted;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tx of xTicks) {
    const { px } = worldToCanvas(viewport, tx, 0);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.beginPath();
    ctx.moveTo(px, origin.py - 3);
    ctx.lineTo(px, origin.py + 4);
    ctx.stroke();
    ctx.fillText(formatTickLabel(tx), px, origin.py + 7);
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const ty of yTicks) {
    if (Math.abs(ty) < 1e-9) continue;
    const { py } = worldToCanvas(viewport, 0, ty);
    if (py < axisTop - 1 || py > axisBottom + 1) continue;
    ctx.beginPath();
    ctx.moveTo(origin.px - 4, py);
    ctx.lineTo(origin.px + 3, py);
    ctx.stroke();
    ctx.fillText(formatTickLabel(ty), origin.px - 8, py);
  }

  // Axis titles with units
  ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('x (m)', axisRight + 10, origin.py - 8);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('y (m)', origin.px + 9, axisTop - 12);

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

  const viewport = useMemo(() => {
    const allPoints =
      showIdealTrajectory && dragCoeff > 0 && idealSamples.length > 0
        ? [...samples, ...idealSamples]
        : samples;
    const bounds = computeWorldBounds(allPoints, 0.14, 12);
    return createViewport(size.width, size.height, bounds, undefined, true);
  }, [samples, idealSamples, showIdealTrajectory, dragCoeff, size.width, size.height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const renderFrame = () => {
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
      const targetW = Math.max(1, Math.round(size.width * dpr));
      const targetH = Math.max(1, Math.round(size.height * dpr));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);

      const palette = readCanvasPalette(theme);

      // Draw grid and cartesian axes
      drawAxesAndGrid(ctx, viewport, palette);

      // Draw launch height elevation line if y0 > 0
      if (y0 > 0) {
        const base = worldToCanvas(viewport, 0, 0);
        const start = worldToCanvas(viewport, 0, y0);
        ctx.save();
        ctx.strokeStyle = palette.textMuted;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(base.px, base.py);
        ctx.lineTo(start.px, start.py);
        ctx.stroke();
        ctx.restore();
      }

      // Draw dashed ideal trajectory when drag is active
      if (showIdealTrajectory && dragCoeff > 0 && idealSamples.length > 1) {
        ctx.save();
        ctx.strokeStyle = palette.accentSecondary;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.85;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        idealSamples.forEach((pt, index) => {
          const { px, py } = worldToCanvas(viewport, pt.x, pt.y);
          if (index === 0) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        });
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
        samples.forEach((pt, index) => {
          const { px, py } = worldToCanvas(viewport, pt.x, pt.y);
          if (index === 0) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        });
        ctx.stroke();
        ctx.restore();
      }

      // Draw solid trajectory up to currentTime
      const currentSample = interpolateSample(samples, currentTime);
      if (samples.length > 1 && currentSample) {
        ctx.save();
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < samples.length; i++) {
          const pt = samples[i];
          if (pt.t > currentTime) {
            break;
          }
          const { px, py } = worldToCanvas(viewport, pt.x, pt.y);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        const curPos = worldToCanvas(viewport, currentSample.x, currentSample.y);
        if (!started) {
          ctx.moveTo(curPos.px, curPos.py);
        } else {
          ctx.lineTo(curPos.px, curPos.py);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Optional peak height marker
      if (showPeakMarker && metrics.maxHeight > y0 + 0.05) {
        const peak = findPeakSample(samples);
        if (peak) {
          const peakScreen = worldToCanvas(viewport, peak.x, peak.y);
          const groundScreen = worldToCanvas(viewport, peak.x, 0);

          ctx.save();
          ctx.strokeStyle = palette.accent;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(peakScreen.px, peakScreen.py);
          ctx.lineTo(groundScreen.px, groundScreen.py);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;

          ctx.fillStyle = palette.surface;
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(peakScreen.px, peakScreen.py, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = palette.text;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`Hmax ${metrics.maxHeight.toFixed(1)} m`, peakScreen.px, peakScreen.py - 8);
          ctx.restore();
        }
      }

      // Draw animated projectile & optional velocity vectors
      if (currentSample) {
        const { px, py } = worldToCanvas(viewport, currentSample.x, currentSample.y);

        if (showVelocityVectors && currentSample.speed > 0.1) {
          const maxSpeed = samples.reduce((acc, s) => Math.max(acc, s.speed), 1);
          const vecScale = 58 / Math.max(maxSpeed, 1);
          const vxPx = currentSample.vx * vecScale;
          const vyPx = -currentSample.vy * vecScale;

          drawArrow(ctx, px, py, px + vxPx, py, palette.accentSecondary, 1.75, 'vx', 5, 0);
          drawArrow(
            ctx,
            px,
            py,
            px,
            py + vyPx,
            palette.accentSecondary,
            1.75,
            'vy',
            6,
            vyPx < 0 ? -4 : 6,
          );
          drawArrow(ctx, px, py, px + vxPx, py + vyPx, palette.text, 2.25, 'v', 6, -6);
        }

        // Projectile halo + body
        ctx.save();
        ctx.fillStyle = palette.accent;
        ctx.globalAlpha = 0.2;
        ctx.beginPath();
        ctx.arc(px, py, 13, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.fillStyle = palette.accent;
        ctx.strokeStyle = palette.surface;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      const rafId = window.requestAnimationFrame(renderFrame);
      return () => window.cancelAnimationFrame(rafId);
    }

    renderFrame();
    return undefined;
  }, [
    size,
    viewport,
    samples,
    idealSamples,
    metrics,
    currentTime,
    y0,
    dragCoeff,
    theme,
    showVelocityVectors,
    showPeakMarker,
    showIdealTrajectory,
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
        ref={canvasRef}
        role="img"
        aria-label="Grafico interattivo della traiettoria del moto parabolico"
        className="block h-full w-full"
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
