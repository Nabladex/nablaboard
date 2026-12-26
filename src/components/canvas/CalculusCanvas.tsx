import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { CalculusSimulationResult } from '../../engine/calculus';
import type { ThemeMode } from '../../store/useAppStore';
import {
  canvasToWorld,
  computeNiceTicks,
  createViewport,
  worldToCanvas,
} from './viewport';

export interface CalculusCanvasProps {
  simulation: CalculusSimulationResult;
  theme: ThemeMode;
  showTangent?: boolean;
  showRiemann?: boolean;
  showDerivative?: boolean;
  minXPoint?: number;
  maxXPoint?: number;
  xPointStep?: number;
  onChangeXPoint?: (nextX: number) => void;
  className?: string;
}

interface CanvasPalette {
  surface: string;
  surfaceMuted: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentSecondary: string;
  accentSecondarySoft: string;
  border: string;
  borderStrong: string;
  gridMajor: string;
  gridMinor: string;
}

const FALLBACK_PALETTES: Record<ThemeMode, CanvasPalette> = {
  paper: {
    surface: '#ffffff',
    surfaceMuted: '#eef2f6',
    text: '#1e252b',
    textMuted: '#52606d',
    accent: '#1d4ed8',
    accentSoft: 'rgba(29, 78, 216, 0.14)',
    accentSecondary: '#b91c1c',
    accentSecondarySoft: 'rgba(185, 28, 28, 0.16)',
    border: '#d4dce4',
    borderStrong: '#b8c4d0',
    gridMajor: 'rgba(29, 78, 216, 0.14)',
    gridMinor: 'rgba(29, 78, 216, 0.06)',
  },
  chalkboard: {
    surface: '#1d2724',
    surfaceMuted: '#222f2b',
    text: '#f0ede4',
    textMuted: '#a6b0aa',
    accent: '#f2d16b',
    accentSoft: 'rgba(242, 209, 107, 0.18)',
    accentSecondary: '#7dd3d8',
    accentSecondarySoft: 'rgba(125, 211, 216, 0.18)',
    border: '#2e3d38',
    borderStrong: '#3f524c',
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
    surfaceMuted: pick('--nb-surface-muted', fallback.surfaceMuted),
    text: pick('--nb-text', fallback.text),
    textMuted: pick('--nb-text-muted', fallback.textMuted),
    accent: pick('--nb-accent', fallback.accent),
    accentSoft: pick('--nb-accent-soft', fallback.accentSoft),
    accentSecondary: pick('--nb-accent-secondary', fallback.accentSecondary),
    accentSecondarySoft: pick('--nb-accent-secondary-soft', fallback.accentSecondarySoft),
    border: pick('--nb-border', fallback.border),
    borderStrong: pick('--nb-border-strong', fallback.borderStrong),
    gridMajor: pick('--nb-grid-major', fallback.gridMajor),
    gridMinor: pick('--nb-grid-minor', fallback.gridMinor),
  };
}

function colorWithAlpha(color: string, alpha: number): string {
  const trimmed = color.trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    } else if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    }
  }
  const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
  }
  return trimmed;
}

function formatTick(value: number): string {
  if (Math.abs(value) < 1e-9) return '0';
  if (Math.abs(value) >= 100 || Number.isInteger(value)) {
    return String(Math.round(value));
  }
  if (Math.abs(value) >= 10) {
    return Number(value.toFixed(1)).toString();
  }
  return Number(value.toFixed(2)).toString();
}

function clampAndRound(value: number, min: number, max: number, step: number): number {
  const clamped = Math.min(Math.max(value, min), max);
  const safeStep = step > 0 && Number.isFinite(step) ? step : 0.1;
  const snapped = Math.round(clamped / safeStep) * safeStep;
  const decimals = Math.max(0, Math.min(6, Math.ceil(-Math.log10(safeStep))));
  const rounded = Number(snapped.toFixed(decimals));
  const bounded = Math.min(Math.max(rounded, min), max);
  return Object.is(bounded, -0) ? 0 : bounded;
}

function computeYBounds(
  simulation: CalculusSimulationResult,
  showDerivative: boolean,
): { minY: number; maxY: number } {
  const values: number[] = [0];

  for (const s of simulation.samples) {
    if (Number.isFinite(s.y)) {
      values.push(s.y);
    }
    if (showDerivative && Number.isFinite(s.derivative)) {
      values.push(s.derivative);
    }
  }

  if (Number.isFinite(simulation.tangent.y0)) {
    values.push(simulation.tangent.y0);
  }

  for (const p of simulation.integral.partitions) {
    if (Number.isFinite(p.height)) values.push(p.height);
    if (Number.isFinite(p.yLeft)) values.push(p.yLeft);
    if (Number.isFinite(p.yRight)) values.push(p.yRight);
  }

  const MAX_ABS = 40;
  const finite = values.filter((v) => Number.isFinite(v));
  const rawMin = finite.length > 0 ? Math.min(...finite) : -3;
  const rawMax = finite.length > 0 ? Math.max(...finite) : 3;

  let minY = Math.max(rawMin, -MAX_ABS);
  let maxY = Math.min(rawMax, MAX_ABS);

  if (maxY - minY < 2) {
    const mid = (minY + maxY) / 2;
    minY = mid - 1.5;
    maxY = mid + 1.5;
  }

  const span = maxY - minY;
  const pad = span * 0.14;
  return {
    minY: minY - pad,
    maxY: maxY + pad,
  };
}

const RIEMANN_METHOD_LABELS: Record<CalculusSimulationResult['params']['riemannMethod'], string> = {
  left: 'sinistra',
  right: 'destra',
  midpoint: 'punto medio',
  trapezoid: 'trapezi',
};

export function CalculusCanvas({
  simulation,
  theme,
  showTangent = true,
  showRiemann = true,
  showDerivative = false,
  minXPoint = -5,
  maxXPoint = 5,
  xPointStep = 0.1,
  onChangeXPoint,
  className = '',
}: CalculusCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDraggingRef = useRef(false);
  const cachedRectRef = useRef<DOMRect | null>(null);
  const pendingPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastEmittedXRef = useRef<number>(simulation.tangent.x0);

  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 720,
    height: 400,
  });
  const [isDragging, setIsDragging] = useState(false);

  // Responsive container sizing with ResizeObserver (safe in jsdom)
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
            : { width: w, height: h },
        );
      }
    };

    const rect = container.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  const viewport = useMemo(() => {
    const { minY, maxY } = computeYBounds(simulation, showDerivative);
    return createViewport(
      size.width,
      size.height,
      {
        minX: simulation.domain[0],
        maxX: simulation.domain[1],
        minY,
        maxY,
      },
      { top: 24, right: 24, bottom: 38, left: 48 },
      false,
    );
  }, [simulation, showDerivative, size.width, size.height]);

  const minBound = Math.min(minXPoint, maxXPoint);
  const maxBound = Math.max(minXPoint, maxXPoint);

  const palette = useMemo(() => readCanvasPalette(theme), [theme]);

  useEffect(() => {
    lastEmittedXRef.current = simulation.tangent.x0;
  }, [simulation.tangent.x0]);

  useEffect(() => {
    if (isDraggingRef.current && canvasRef.current) {
      cachedRectRef.current = canvasRef.current.getBoundingClientRect();
    } else {
      cachedRectRef.current = null;
    }
  }, [size.width, size.height]);

  useEffect(() => {
    if (!isDragging || typeof window === 'undefined') {
      return;
    }
    const invalidateCachedRect = () => {
      cachedRectRef.current = null;
    };
    window.addEventListener('scroll', invalidateCachedRect, { passive: true, capture: true });
    window.addEventListener('resize', invalidateCachedRect, { passive: true });
    return () => {
      window.removeEventListener('scroll', invalidateCachedRect, { capture: true });
      window.removeEventListener('resize', invalidateCachedRect);
    };
  }, [isDragging]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(rafIdRef.current);
        }
        rafIdRef.current = null;
      }
      pendingPointerRef.current = null;
      cachedRectRef.current = null;
      isDraggingRef.current = false;
    };
  }, []);

  const updateXFromClient = useCallback(
    (clientX: number, clientY: number) => {
      if (!onChangeXPoint || !canvasRef.current) {
        return;
      }
      const rect = cachedRectRef.current ?? canvasRef.current.getBoundingClientRect();
      if (isDraggingRef.current) {
        cachedRectRef.current = rect;
      }
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const world = canvasToWorld(viewport, px, py);
      const nextX = clampAndRound(world.x, minBound, maxBound, xPointStep);
      if (Object.is(lastEmittedXRef.current, nextX)) {
        return;
      }
      lastEmittedXRef.current = nextX;
      onChangeXPoint(nextX);
    },
    [onChangeXPoint, viewport, minBound, maxBound, xPointStep],
  );

  const updateXFromClientRef = useRef(updateXFromClient);
  updateXFromClientRef.current = updateXFromClient;

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
      if (!onChangeXPoint || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }

      const currentX = simulation.tangent.x0;
      const smallStep = xPointStep > 0 && Number.isFinite(xPointStep) ? xPointStep : 0.1;
      const largeStep = Math.max(1, smallStep * 10);

      let rawNextX: number | null = null;
      switch (event.key) {
        case 'ArrowLeft':
        case 'ArrowDown':
          rawNextX = currentX - smallStep;
          break;
        case 'ArrowRight':
        case 'ArrowUp':
          rawNextX = currentX + smallStep;
          break;
        case 'PageDown':
          rawNextX = currentX - largeStep;
          break;
        case 'PageUp':
          rawNextX = currentX + largeStep;
          break;
        case 'Home':
          rawNextX = minBound;
          break;
        case 'End':
          rawNextX = maxBound;
          break;
        default:
          return;
      }

      event.preventDefault();
      const nextX = clampAndRound(rawNextX, minBound, maxBound, smallStep);
      if (nextX !== currentX) {
        onChangeXPoint(nextX);
      }
    },
    [onChangeXPoint, simulation.tangent.x0, xPointStep, minBound, maxBound],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (!onChangeXPoint) {
        return;
      }
      if (rafIdRef.current !== null) {
        if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(rafIdRef.current);
        }
        rafIdRef.current = null;
      }
      pendingPointerRef.current = null;
      isDraggingRef.current = true;
      setIsDragging(true);
      cachedRectRef.current = canvasRef.current?.getBoundingClientRect() ?? null;
      if (typeof event.currentTarget.setPointerCapture === 'function') {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore environments where pointer capture is unsupported
        }
      }
      updateXFromClient(event.clientX, event.clientY);
    },
    [onChangeXPoint, updateXFromClient],
  );

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current) {
      return;
    }
    pendingPointerRef.current = { clientX: event.clientX, clientY: event.clientY };
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      const point = pendingPointerRef.current;
      pendingPointerRef.current = null;
      updateXFromClientRef.current(point.clientX, point.clientY);
      return;
    }
    if (rafIdRef.current !== null) {
      return;
    }
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      const point = pendingPointerRef.current;
      pendingPointerRef.current = null;
      if (point && isDraggingRef.current) {
        updateXFromClientRef.current(point.clientX, point.clientY);
      }
    });
  }, []);

  const endDrag = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current) {
      return;
    }
    if (rafIdRef.current !== null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = null;
    }
    const pendingPoint = pendingPointerRef.current;
    pendingPointerRef.current = null;
    if (pendingPoint) {
      updateXFromClientRef.current(pendingPoint.clientX, pendingPoint.clientY);
    }
    isDraggingRef.current = false;
    cachedRectRef.current = null;
    setIsDragging(false);
    if (typeof event.currentTarget.releasePointerCapture === 'function') {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer wasn't captured
      }
    }
  }, []);

  // Main Canvas 2D drawing routine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.getContext !== 'function') {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const dpr =
      typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
        ? Math.max(1, window.devicePixelRatio)
        : 1;

    const targetW = Math.max(1, Math.round(size.width));
    const targetH = Math.max(1, Math.round(size.height));
    const pixelW = Math.round(targetW * dpr);
    const pixelH = Math.round(targetH * dpr);
    if (canvas.width !== pixelW) {
      canvas.width = pixelW;
    }
    if (canvas.height !== pixelH) {
      canvas.height = pixelH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { bounds, margins, plotWidth, plotHeight } = viewport;

    const positiveFill = colorWithAlpha(palette.accent, theme === 'chalkboard' ? 0.22 : 0.18);
    const positiveStroke = colorWithAlpha(palette.accent, theme === 'chalkboard' ? 0.65 : 0.55);
    const negativeFill = colorWithAlpha(
      palette.accentSecondary,
      theme === 'chalkboard' ? 0.24 : 0.2,
    );
    const negativeStroke = colorWithAlpha(
      palette.accentSecondary,
      theme === 'chalkboard' ? 0.68 : 0.58,
    );
    const derivativeColor =
      theme === 'chalkboard'
        ? colorWithAlpha(palette.accentSecondary, 0.88)
        : colorWithAlpha(palette.textMuted, 0.85);
    const tangentColor = palette.accentSecondary;

    // 1. Clear surface
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, targetW, targetH);

    const fontMono =
      '11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
    const fontLabel =
      '600 11px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

    // 2. Grid lines
    const xTicks = computeNiceTicks(bounds.minX, bounds.maxX, Math.max(4, Math.floor(plotWidth / 80)));
    const yTicks = computeNiceTicks(bounds.minY, bounds.maxY, Math.max(4, Math.floor(plotHeight / 58)));

    ctx.save();
    ctx.beginPath();
    ctx.rect(margins.left, margins.top, plotWidth, plotHeight);
    ctx.clip();

    ctx.strokeStyle = palette.gridMinor;
    ctx.lineWidth = 1;
    for (const tx of xTicks) {
      const { px } = worldToCanvas(viewport, tx, 0);
      ctx.beginPath();
      ctx.moveTo(px, margins.top);
      ctx.lineTo(px, margins.top + plotHeight);
      ctx.stroke();
    }
    for (const ty of yTicks) {
      const { py } = worldToCanvas(viewport, 0, ty);
      ctx.beginPath();
      ctx.moveTo(margins.left, py);
      ctx.lineTo(margins.left + plotWidth, py);
      ctx.stroke();
    }

    // 3. Axes (x = 0 and y = 0)
    const origin = worldToCanvas(viewport, 0, 0);
    const xAxisY = Math.min(Math.max(origin.py, margins.top), margins.top + plotHeight);
    const yAxisX = Math.min(Math.max(origin.px, margins.left), margins.left + plotWidth);

    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = 1.4;
    if (bounds.minY <= 0 && bounds.maxY >= 0) {
      ctx.beginPath();
      ctx.moveTo(margins.left, origin.py);
      ctx.lineTo(margins.left + plotWidth, origin.py);
      ctx.stroke();
    }
    if (bounds.minX <= 0 && bounds.maxX >= 0) {
      ctx.beginPath();
      ctx.moveTo(origin.px, margins.top);
      ctx.lineTo(origin.px, margins.top + plotHeight);
      ctx.stroke();
    }

    // 4. Riemann partitions (rectangles or trapezoids)
    if (showRiemann && simulation.integral.partitions.length > 0) {
      const method = simulation.params.riemannMethod;
      const zeroY = origin.py;

      for (const part of simulation.integral.partitions) {
        const pLeft = worldToCanvas(viewport, part.xLeft, 0);
        const pRight = worldToCanvas(viewport, part.xRight, 0);
        const leftPx = Math.min(pLeft.px, pRight.px);
        const rectW = Math.abs(pRight.px - pLeft.px);

        if (method === 'trapezoid') {
          const yLeftPx = worldToCanvas(viewport, part.xLeft, part.yLeft).py;
          const yRightPx = worldToCanvas(viewport, part.xRight, part.yRight).py;

          const drawTrapezoid = () => {
            ctx.beginPath();
            ctx.moveTo(pLeft.px, zeroY);
            ctx.lineTo(pLeft.px, yLeftPx);
            ctx.lineTo(pRight.px, yRightPx);
            ctx.lineTo(pRight.px, zeroY);
            ctx.closePath();
          };

          // Clip positive half (above x-axis)
          ctx.save();
          ctx.beginPath();
          ctx.rect(margins.left, margins.top, plotWidth, Math.max(0, zeroY - margins.top));
          ctx.clip();
          drawTrapezoid();
          ctx.fillStyle = positiveFill;
          ctx.fill();
          ctx.strokeStyle = positiveStroke;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();

          // Clip negative half (below x-axis)
          ctx.save();
          ctx.beginPath();
          ctx.rect(
            margins.left,
            zeroY,
            plotWidth,
            Math.max(0, margins.top + plotHeight - zeroY),
          );
          ctx.clip();
          drawTrapezoid();
          ctx.fillStyle = negativeFill;
          ctx.fill();
          ctx.strokeStyle = negativeStroke;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } else {
          const heightPx = worldToCanvas(viewport, part.sampleX, part.height).py;
          const isPositive = part.height >= 0;
          const rectTop = Math.min(zeroY, heightPx);
          const rectH = Math.abs(zeroY - heightPx);

          ctx.fillStyle = isPositive ? positiveFill : negativeFill;
          ctx.strokeStyle = isPositive ? positiveStroke : negativeStroke;
          ctx.lineWidth = 1;
          ctx.fillRect(leftPx, rectTop, rectW, rectH);
          ctx.strokeRect(leftPx, rectTop, rectW, rectH);

          // Small sample dot on the chosen evaluation point
          if (simulation.integral.partitions.length <= 28) {
            const samplePt = worldToCanvas(viewport, part.sampleX, part.height);
            ctx.beginPath();
            ctx.arc(samplePt.px, samplePt.py, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = isPositive ? palette.accent : palette.accentSecondary;
            ctx.fill();
          }
        }
      }

      // Highlight interval bounds x₁ and x₂
      const x1Px = worldToCanvas(viewport, simulation.params.intervalStart, 0).px;
      const x2Px = worldToCanvas(viewport, simulation.params.intervalEnd, 0).px;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = colorWithAlpha(palette.accent, 0.55);
      ctx.lineWidth = 1.1;
      for (const boundPx of [x1Px, x2Px]) {
        ctx.beginPath();
        ctx.moveTo(boundPx, margins.top);
        ctx.lineTo(boundPx, margins.top + plotHeight);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Optional derivative curve f'(x) (dashed)
    if (showDerivative && simulation.samples.length > 1) {
      ctx.save();
      ctx.strokeStyle = derivativeColor;
      ctx.lineWidth = 1.9;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      let started = false;
      for (const s of simulation.samples) {
        if (!Number.isFinite(s.derivative)) {
          started = false;
          continue;
        }
        const pt = worldToCanvas(viewport, s.x, s.derivative);
        if (!started) {
          ctx.moveTo(pt.px, pt.py);
          started = true;
        } else {
          ctx.lineTo(pt.px, pt.py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 6. Main function curve f(x)
    if (simulation.samples.length > 1) {
      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let started = false;
      for (const s of simulation.samples) {
        if (!Number.isFinite(s.y)) {
          started = false;
          continue;
        }
        const pt = worldToCanvas(viewport, s.x, s.y);
        if (!started) {
          ctx.moveTo(pt.px, pt.py);
          started = true;
        } else {
          ctx.lineTo(pt.px, pt.py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 7. Tangent line, slope triangle, and interactive point handle
    if (showTangent) {
      const { x0, y0, slope, intercept } = simulation.tangent;
      if (Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(slope)) {
        const yLeftLine = slope * bounds.minX + intercept;
        const yRightLine = slope * bounds.maxX + intercept;
        const lineStart = worldToCanvas(viewport, bounds.minX, yLeftLine);
        const lineEnd = worldToCanvas(viewport, bounds.maxX, yRightLine);

        // Full tangent line
        ctx.save();
        ctx.strokeStyle = tangentColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lineStart.px, lineStart.py);
        ctx.lineTo(lineEnd.px, lineEnd.py);
        ctx.stroke();
        ctx.restore();

        // Slope triangle (Δx = 1 in world units, scaled down if plot is tight)
        const worldSpanX = bounds.maxX - bounds.minX;
        const dxWorld = worldSpanX > 8 ? 1 : Math.max(0.4, Number((worldSpanX * 0.12).toFixed(1)));
        const dyWorld = slope * dxWorld;
        const p0 = worldToCanvas(viewport, x0, y0);
        const p1 = worldToCanvas(viewport, x0 + dxWorld, y0);
        const p2 = worldToCanvas(viewport, x0 + dxWorld, y0 + dyWorld);

        if (Math.abs(p2.py - p1.py) > 6 && Math.abs(p1.px - p0.px) > 12) {
          ctx.save();
          ctx.fillStyle = colorWithAlpha(tangentColor, theme === 'chalkboard' ? 0.18 : 0.12);
          ctx.strokeStyle = colorWithAlpha(tangentColor, 0.72);
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(p0.px, p0.py);
          ctx.lineTo(p1.px, p1.py);
          ctx.lineTo(p2.px, p2.py);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Guide line from x0 on x-axis to point on curve
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = colorWithAlpha(palette.textMuted, 0.45);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p0.px, origin.py);
        ctx.lineTo(p0.px, p0.py);
        ctx.stroke();
        ctx.restore();

        // Outer halo for interactive handle
        ctx.save();
        ctx.beginPath();
        ctx.arc(p0.px, p0.py, isDragging ? 11 : 9, 0, Math.PI * 2);
        ctx.fillStyle = colorWithAlpha(tangentColor, isDragging ? 0.28 : 0.18);
        ctx.fill();

        // Inner handle dot
        ctx.beginPath();
        ctx.arc(p0.px, p0.py, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = tangentColor;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = palette.surface;
        ctx.stroke();
        ctx.restore();

        // Slope pill label m = f'(x₀)
        const slopeLabel = `m = f'(${formatTick(x0)}) = ${slope.toFixed(2)}`;
        ctx.save();
        ctx.font = fontLabel;
        const textWidth = ctx.measureText(slopeLabel).width;
        const pillW = textWidth + 14;
        const pillH = 22;
        let pillX = p0.px + 12;
        let pillY = p0.py - 30;
        if (pillX + pillW > margins.left + plotWidth - 4) {
          pillX = p0.px - pillW - 12;
        }
        if (pillY < margins.top + 4) {
          pillY = p0.py + 14;
        }

        ctx.fillStyle = palette.surface;
        ctx.strokeStyle = colorWithAlpha(tangentColor, 0.75);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, pillH, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = palette.text;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(slopeLabel, pillX + 7, pillY + pillH / 2 + 0.5);
        ctx.restore();
      }
    }

    ctx.restore();

    // 8. Plot frame border
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(margins.left, margins.top, plotWidth, plotHeight);

    // 9. Axis ticks and labels
    ctx.font = fontMono;
    ctx.fillStyle = palette.textMuted;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const tx of xTicks) {
      const { px } = worldToCanvas(viewport, tx, 0);
      if (px < margins.left + 2 || px > margins.left + plotWidth - 2) continue;
      ctx.strokeStyle = palette.borderStrong;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, margins.top + plotHeight);
      ctx.lineTo(px, margins.top + plotHeight + 4);
      ctx.stroke();
      ctx.fillText(formatTick(tx), px, margins.top + plotHeight + 7);
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const ty of yTicks) {
      const { py } = worldToCanvas(viewport, 0, ty);
      if (py < margins.top + 2 || py > margins.top + plotHeight - 2) continue;
      ctx.strokeStyle = palette.borderStrong;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(margins.left - 4, py);
      ctx.lineTo(margins.left, py);
      ctx.stroke();
      ctx.fillText(formatTick(ty), margins.left - 8, py);
    }

    // Small axis names (x, y)
    ctx.font = fontLabel;
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('x', margins.left + plotWidth - 4, xAxisY - 6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('y', yAxisX + 6, margins.top + 4);

    // 10. Compact legend inside top-left of plot area
    const legendItems: Array<{ label: string; color: string; dashed?: boolean }> = [
      { label: 'f(x)', color: palette.accent },
    ];
    if (showDerivative) {
      legendItems.push({ label: "f'(x)", color: derivativeColor, dashed: true });
    }
    if (showTangent) {
      legendItems.push({ label: 'Tangente', color: tangentColor });
    }
    ctx.font = fontLabel;
    let lx = margins.left + 10;
    const ly = margins.top + 12;
    for (const item of legendItems) {
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      if (item.dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + 16, ly);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = palette.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.label, lx + 21, ly);
      lx += 21 + ctx.measureText(item.label).width + 14;
    }
  }, [
    simulation,
    theme,
    palette,
    viewport,
    size.width,
    size.height,
    showTangent,
    showRiemann,
    showDerivative,
    isDragging,
  ]);

  const methodLabel = RIEMANN_METHOD_LABELS[simulation.params.riemannMethod];
  const isInteractive = Boolean(onChangeXPoint);
  const currentX = simulation.tangent.x0;
  const rawValueNow = Number(currentX.toFixed(2));
  const ariaValueNow = Object.is(rawValueNow, -0) ? 0 : rawValueNow;
  const x0Text = (Object.is(rawValueNow, -0) ? 0 : currentX).toFixed(2);
  const slopeText = Number.isFinite(simulation.tangent.slope)
    ? `, f'(x₀) = ${simulation.tangent.slope.toFixed(2)}`
    : '';
  const ariaValueText = `x₀ = ${x0Text}${slopeText}`;
  const chartSummary = `Grafico interattivo di f(x), retta tangente in x₀ = ${currentX.toFixed(1)} e partizioni di Riemann (${methodLabel})`;

  return (
    <div
      ref={containerRef}
      className={`nb-theme-transition relative h-[340px] w-full rounded-2xl border sm:h-[380px] lg:h-[410px] ${className}`}
      style={{
        backgroundColor: 'var(--nb-surface)',
        borderColor: 'var(--nb-border)',
        boxShadow: 'var(--nb-shadow)',
      }}
    >
      <canvas
        ref={canvasRef}
        tabIndex={isInteractive ? 0 : undefined}
        role={isInteractive ? 'slider' : 'img'}
        aria-label={isInteractive ? 'Punto di tangenza x₀ sul grafico' : chartSummary}
        aria-description={isInteractive ? chartSummary : undefined}
        aria-valuemin={isInteractive ? minBound : undefined}
        aria-valuemax={isInteractive ? maxBound : undefined}
        aria-valuenow={isInteractive ? ariaValueNow : undefined}
        aria-valuetext={isInteractive ? ariaValueText : undefined}
        onKeyDown={isInteractive ? handleKeyDown : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`block h-full w-full rounded-[15px] touch-none ${
          isInteractive ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      />
    </div>
  );
}
