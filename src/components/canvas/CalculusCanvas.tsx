import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { CalculusSimulationResult } from '../../engine/calculus';
import type { ThemeMode } from '../../store/useAppStore';
import {
  AccessibleCanvasSummary,
  buildCalculusCanvasSummary,
  computeCalculusSecondDerivative,
} from './AccessibleCanvasSummary';
import { computeBaseYExtrema, finalizeYBounds } from './calculusBounds';
import {
  canvasToWorld,
  computeNiceTicks,
  createViewport,
  worldToCanvasX,
  worldToCanvasY,
} from './viewport';
import { useCanvasPalette } from './palette';
import { syncCanvasDimensions } from './trajectoryBuffers';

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

const RIEMANN_METHOD_LABELS: Record<CalculusSimulationResult['params']['riemannMethod'], string> = {
  left: 'sinistra',
  right: 'destra',
  midpoint: 'punto medio',
  trapezoid: 'trapezi',
};

const FONT_MONO =
  '11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
const FONT_LABEL =
  '600 11px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function getCanvas2dContext(canvas: HTMLCanvasElement | null): CanvasRenderingContext2D | null {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return null;
  }
  try {
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}

function getDevicePixelRatio(): number {
  return typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
    ? Math.max(1, window.devicePixelRatio)
    : 1;
}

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
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dynamicCanvasRef = useRef<HTMLCanvasElement | null>(null);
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

  const baseYExtrema = useMemo(
    () =>
      computeBaseYExtrema(
        simulation.samples,
        simulation.integral.partitions,
        showDerivative,
      ),
    [simulation.samples, simulation.integral.partitions, showDerivative],
  );

  const { minY, maxY } = finalizeYBounds(baseYExtrema, simulation.tangent.y0);
  const minX = simulation.domain[0];
  const maxX = simulation.domain[1];

  const viewport = useMemo(
    () =>
      createViewport(
        size.width,
        size.height,
        {
          minX,
          maxX,
          minY,
          maxY,
        },
        { top: 24, right: 24, bottom: 38, left: 48 },
        false,
      ),
    [size.width, size.height, minX, maxX, minY, maxY],
  );

  const minBound = Math.min(minXPoint, maxXPoint);
  const maxBound = Math.max(minXPoint, maxXPoint);

  const palette = useCanvasPalette(theme);

  useEffect(() => {
    lastEmittedXRef.current = simulation.tangent.x0;
  }, [simulation.tangent.x0]);

  useEffect(() => {
    if (isDraggingRef.current && dynamicCanvasRef.current) {
      cachedRectRef.current = dynamicCanvasRef.current.getBoundingClientRect();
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
      if (!onChangeXPoint || !dynamicCanvasRef.current) {
        return;
      }
      const rect = cachedRectRef.current ?? dynamicCanvasRef.current.getBoundingClientRect();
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
      cachedRectRef.current = dynamicCanvasRef.current?.getBoundingClientRect() ?? null;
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

  // Static background layer: surface, grid, axes, Riemann partitions, f'(x), f(x), frame, ticks, labels, legend
  useLayoutEffect(() => {
    const canvas = staticCanvasRef.current;
    const ctx = getCanvas2dContext(canvas);
    if (!canvas || !ctx) {
      return;
    }

    const dpr = getDevicePixelRatio();
    syncCanvasDimensions(canvas, size.width, size.height, dpr);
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
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, size.width, size.height);

    // 2. Grid lines
    const xTicks = computeNiceTicks(bounds.minX, bounds.maxX, Math.max(4, Math.floor(plotWidth / 80)));
    const yTicks = computeNiceTicks(bounds.minY, bounds.maxY, Math.max(4, Math.floor(plotHeight / 58)));

    ctx.save();
    ctx.beginPath();
    ctx.rect(margins.left, margins.top, plotWidth, plotHeight);
    ctx.clip();

    ctx.strokeStyle = palette.gridMinor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const tx of xTicks) {
      const px = worldToCanvasX(viewport, tx);
      ctx.moveTo(px, margins.top);
      ctx.lineTo(px, margins.top + plotHeight);
    }
    for (const ty of yTicks) {
      const py = worldToCanvasY(viewport, ty);
      ctx.moveTo(margins.left, py);
      ctx.lineTo(margins.left + plotWidth, py);
    }
    ctx.stroke();

    // 3. Axes (x = 0 and y = 0)
    const originPx = worldToCanvasX(viewport, 0);
    const originPy = worldToCanvasY(viewport, 0);
    const xAxisY = Math.min(Math.max(originPy, margins.top), margins.top + plotHeight);
    const yAxisX = Math.min(Math.max(originPx, margins.left), margins.left + plotWidth);

    ctx.strokeStyle = palette.axisStroke;
    ctx.lineWidth = 1.4;
    if (bounds.minY <= 0 && bounds.maxY >= 0) {
      ctx.beginPath();
      ctx.moveTo(margins.left, originPy);
      ctx.lineTo(margins.left + plotWidth, originPy);
      ctx.stroke();
    }
    if (bounds.minX <= 0 && bounds.maxX >= 0) {
      ctx.beginPath();
      ctx.moveTo(originPx, margins.top);
      ctx.lineTo(originPx, margins.top + plotHeight);
      ctx.stroke();
    }

    // 4. Riemann partitions (rectangles or trapezoids)
    const partitions = simulation.integral.partitions;
    if (showRiemann && partitions.length > 0) {
      const method = simulation.params.riemannMethod;
      const zeroY = originPy;

      if (method === 'trapezoid') {
        const positiveClipHeight = Math.max(0, zeroY - margins.top);
        const negativeClipHeight = Math.max(0, margins.top + plotHeight - zeroY);

        let hasPositive = false;
        let hasNegative = false;
        for (const part of partitions) {
          if (part.yLeft > 0 || part.yRight > 0) hasPositive = true;
          if (part.yLeft < 0 || part.yRight < 0) hasNegative = true;
          if (hasPositive && hasNegative) break;
        }

        if (hasPositive && positiveClipHeight > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(margins.left, margins.top, plotWidth, positiveClipHeight);
          ctx.clip();
          ctx.beginPath();
          for (const part of partitions) {
            if (part.yLeft <= 0 && part.yRight <= 0) continue;
            const leftPx = worldToCanvasX(viewport, part.xLeft);
            const rightPx = worldToCanvasX(viewport, part.xRight);
            const yLeftPx = worldToCanvasY(viewport, part.yLeft);
            const yRightPx = worldToCanvasY(viewport, part.yRight);
            ctx.moveTo(leftPx, zeroY);
            ctx.lineTo(leftPx, yLeftPx);
            ctx.lineTo(rightPx, yRightPx);
            ctx.lineTo(rightPx, zeroY);
            ctx.closePath();
          }
          ctx.fillStyle = positiveFill;
          ctx.fill();
          ctx.strokeStyle = positiveStroke;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        if (hasNegative && negativeClipHeight > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(margins.left, zeroY, plotWidth, negativeClipHeight);
          ctx.clip();
          ctx.beginPath();
          for (const part of partitions) {
            if (part.yLeft >= 0 && part.yRight >= 0) continue;
            const leftPx = worldToCanvasX(viewport, part.xLeft);
            const rightPx = worldToCanvasX(viewport, part.xRight);
            const yLeftPx = worldToCanvasY(viewport, part.yLeft);
            const yRightPx = worldToCanvasY(viewport, part.yRight);
            ctx.moveTo(leftPx, zeroY);
            ctx.lineTo(leftPx, yLeftPx);
            ctx.lineTo(rightPx, yRightPx);
            ctx.lineTo(rightPx, zeroY);
            ctx.closePath();
          }
          ctx.fillStyle = negativeFill;
          ctx.fill();
          ctx.strokeStyle = negativeStroke;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
      } else {
        let hasPositive = false;
        let hasNegative = false;
        for (const part of partitions) {
          if (part.height >= 0) hasPositive = true;
          if (part.height < 0) hasNegative = true;
          if (hasPositive && hasNegative) break;
        }

        if (hasPositive) {
          ctx.beginPath();
          for (const part of partitions) {
            if (!(part.height >= 0)) continue;
            const leftRawPx = worldToCanvasX(viewport, part.xLeft);
            const rightRawPx = worldToCanvasX(viewport, part.xRight);
            const leftPx = Math.min(leftRawPx, rightRawPx);
            const rectW = Math.abs(rightRawPx - leftRawPx);
            const heightPx = worldToCanvasY(viewport, part.height);
            const rectTop = Math.min(zeroY, heightPx);
            const rectH = Math.abs(zeroY - heightPx);
            ctx.rect(leftPx, rectTop, rectW, rectH);
          }
          ctx.fillStyle = positiveFill;
          ctx.fill();
          ctx.strokeStyle = positiveStroke;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if (hasNegative) {
          ctx.beginPath();
          for (const part of partitions) {
            if (!(part.height < 0)) continue;
            const leftRawPx = worldToCanvasX(viewport, part.xLeft);
            const rightRawPx = worldToCanvasX(viewport, part.xRight);
            const leftPx = Math.min(leftRawPx, rightRawPx);
            const rectW = Math.abs(rightRawPx - leftRawPx);
            const heightPx = worldToCanvasY(viewport, part.height);
            const rectTop = Math.min(zeroY, heightPx);
            const rectH = Math.abs(zeroY - heightPx);
            ctx.rect(leftPx, rectTop, rectW, rectH);
          }
          ctx.fillStyle = negativeFill;
          ctx.fill();
          ctx.strokeStyle = negativeStroke;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Small sample dots on the chosen evaluation points
        if (partitions.length <= 28) {
          if (hasPositive) {
            ctx.beginPath();
            for (const part of partitions) {
              if (!(part.height >= 0)) continue;
              const samplePx = worldToCanvasX(viewport, part.sampleX);
              const heightPx = worldToCanvasY(viewport, part.height);
              ctx.moveTo(samplePx + 2.2, heightPx);
              ctx.arc(samplePx, heightPx, 2.2, 0, Math.PI * 2);
            }
            ctx.fillStyle = palette.accent;
            ctx.fill();
          }

          if (hasNegative) {
            ctx.beginPath();
            for (const part of partitions) {
              if (!(part.height < 0)) continue;
              const samplePx = worldToCanvasX(viewport, part.sampleX);
              const heightPx = worldToCanvasY(viewport, part.height);
              ctx.moveTo(samplePx + 2.2, heightPx);
              ctx.arc(samplePx, heightPx, 2.2, 0, Math.PI * 2);
            }
            ctx.fillStyle = palette.accentSecondary;
            ctx.fill();
          }
        }
      }

      // Highlight interval bounds x₁ and x₂
      const x1Px = worldToCanvasX(viewport, simulation.params.intervalStart);
      const x2Px = worldToCanvasX(viewport, simulation.params.intervalEnd);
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
    const samples = simulation.samples;
    if (showDerivative && samples.length > 1) {
      ctx.save();
      ctx.strokeStyle = derivativeColor;
      ctx.lineWidth = 1.9;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      let started = false;
      for (const s of samples) {
        if (!Number.isFinite(s.derivative)) {
          started = false;
          continue;
        }
        const px = worldToCanvasX(viewport, s.x);
        const py = worldToCanvasY(viewport, s.derivative);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 6. Main function curve f(x)
    if (samples.length > 1) {
      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let started = false;
      for (const s of samples) {
        if (!Number.isFinite(s.y)) {
          started = false;
          continue;
        }
        const px = worldToCanvasX(viewport, s.x);
        const py = worldToCanvasY(viewport, s.y);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // 8. Plot frame border
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(margins.left, margins.top, plotWidth, plotHeight);

    // 9. Axis ticks and labels
    ctx.font = FONT_MONO;
    ctx.fillStyle = palette.textMuted;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const tx of xTicks) {
      const px = worldToCanvasX(viewport, tx);
      if (px < margins.left + 2 || px > margins.left + plotWidth - 2) continue;
      ctx.strokeStyle = palette.axisStroke;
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
      const py = worldToCanvasY(viewport, ty);
      if (py < margins.top + 2 || py > margins.top + plotHeight - 2) continue;
      ctx.strokeStyle = palette.axisStroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(margins.left - 4, py);
      ctx.lineTo(margins.left, py);
      ctx.stroke();
      ctx.fillText(formatTick(ty), margins.left - 8, py);
    }

    // Small axis names (x, y)
    ctx.font = FONT_LABEL;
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
    ctx.font = FONT_LABEL;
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
    size.width,
    size.height,
    viewport,
    theme,
    palette,
    simulation.samples,
    simulation.integral.partitions,
    simulation.params.riemannMethod,
    simulation.params.intervalStart,
    simulation.params.intervalEnd,
    showRiemann,
    showDerivative,
    showTangent,
  ]);

  // Dynamic foreground layer: tangent line, slope triangle, guide line, interactive handle, slope pill
  useLayoutEffect(() => {
    const canvas = dynamicCanvasRef.current;
    const ctx = getCanvas2dContext(canvas);
    if (!canvas || !ctx) {
      return;
    }

    const dpr = getDevicePixelRatio();
    syncCanvasDimensions(canvas, size.width, size.height, dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    if (!showTangent) {
      return;
    }

    const { x0, y0, slope, intercept } = simulation.tangent;
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(slope)) {
      return;
    }

    const { bounds, margins, plotWidth, plotHeight } = viewport;
    const originPy = worldToCanvasY(viewport, 0);
    const tangentColor = palette.accentSecondary;

    // 7. Tangent line, slope triangle, and interactive point handle
    ctx.save();
    ctx.beginPath();
    ctx.rect(margins.left, margins.top, plotWidth, plotHeight);
    ctx.clip();

    const yLeftLine = slope * bounds.minX + intercept;
    const yRightLine = slope * bounds.maxX + intercept;
    const lineStartPx = worldToCanvasX(viewport, bounds.minX);
    const lineStartPy = worldToCanvasY(viewport, yLeftLine);
    const lineEndPx = worldToCanvasX(viewport, bounds.maxX);
    const lineEndPy = worldToCanvasY(viewport, yRightLine);

    // Full tangent line
    ctx.save();
    ctx.strokeStyle = tangentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lineStartPx, lineStartPy);
    ctx.lineTo(lineEndPx, lineEndPy);
    ctx.stroke();
    ctx.restore();

    // Slope triangle (Δx = 1 in world units, scaled down if plot is tight)
    const worldSpanX = bounds.maxX - bounds.minX;
    const dxWorld = worldSpanX > 8 ? 1 : Math.max(0.4, Number((worldSpanX * 0.12).toFixed(1)));
    const dyWorld = slope * dxWorld;
    const p0Px = worldToCanvasX(viewport, x0);
    const p0Py = worldToCanvasY(viewport, y0);
    const p1Px = worldToCanvasX(viewport, x0 + dxWorld);
    const p2Py = worldToCanvasY(viewport, y0 + dyWorld);

    if (Math.abs(p2Py - p0Py) > 6 && Math.abs(p1Px - p0Px) > 12) {
      ctx.save();
      ctx.fillStyle = colorWithAlpha(tangentColor, theme === 'chalkboard' ? 0.18 : 0.12);
      ctx.strokeStyle = colorWithAlpha(tangentColor, 0.72);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(p0Px, p0Py);
      ctx.lineTo(p1Px, p0Py);
      ctx.lineTo(p1Px, p2Py);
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
    ctx.moveTo(p0Px, originPy);
    ctx.lineTo(p0Px, p0Py);
    ctx.stroke();
    ctx.restore();

    // Outer halo for interactive handle
    ctx.save();
    ctx.beginPath();
    ctx.arc(p0Px, p0Py, isDragging ? 11 : 9, 0, Math.PI * 2);
    ctx.fillStyle = colorWithAlpha(tangentColor, isDragging ? 0.28 : 0.18);
    ctx.fill();

    // Inner handle dot
    ctx.beginPath();
    ctx.arc(p0Px, p0Py, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = tangentColor;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.surface;
    ctx.stroke();
    ctx.restore();

    // Slope pill label m = f'(x₀)
    const slopeLabel = `m = f'(${formatTick(x0)}) = ${slope.toFixed(2)}`;
    ctx.save();
    ctx.font = FONT_LABEL;
    const textWidth = ctx.measureText(slopeLabel).width;
    const pillW = textWidth + 14;
    const pillH = 22;
    let pillX = p0Px + 12;
    let pillY = p0Py - 30;
    if (pillX + pillW > margins.left + plotWidth - 4) {
      pillX = p0Px - pillW - 12;
    }
    if (pillY < margins.top + 4) {
      pillY = p0Py + 14;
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

    ctx.restore();
  }, [
    size.width,
    size.height,
    viewport,
    theme,
    palette,
    showTangent,
    simulation.tangent,
    isDragging,
  ]);

  const summaryId = useId();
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

  const secondDerivative = useMemo(
    () => computeCalculusSecondDerivative(simulation.params, simulation.tangent.x0),
    [simulation.params, simulation.tangent.x0],
  );
  const summaryText = useMemo(
    () =>
      buildCalculusCanvasSummary({
        params: simulation.params,
        tangent: simulation.tangent,
        integral: simulation.integral,
        secondDerivative,
        showTangent,
        showRiemann,
        showDerivative,
      }),
    [
      simulation.params,
      simulation.tangent,
      simulation.integral,
      secondDerivative,
      showTangent,
      showRiemann,
      showDerivative,
    ],
  );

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
        ref={staticCanvasRef}
        aria-hidden="true"
        className="pointer-events-none block h-full w-full rounded-[15px]"
      />
      <canvas
        ref={dynamicCanvasRef}
        tabIndex={isInteractive ? 0 : undefined}
        role={isInteractive ? 'slider' : 'img'}
        aria-label={isInteractive ? 'Punto di tangenza x₀ sul grafico' : chartSummary}
        aria-description={isInteractive ? chartSummary : undefined}
        aria-describedby={summaryId}
        aria-valuemin={isInteractive ? minBound : undefined}
        aria-valuemax={isInteractive ? maxBound : undefined}
        aria-valuenow={isInteractive ? ariaValueNow : undefined}
        aria-valuetext={isInteractive ? ariaValueText : undefined}
        onKeyDown={isInteractive ? handleKeyDown : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`absolute inset-0 block h-full w-full rounded-[15px] touch-none ${
          isInteractive ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      />
      <AccessibleCanvasSummary id={summaryId} summary={summaryText} isPlaying={isDragging} />
    </div>
  );
}
