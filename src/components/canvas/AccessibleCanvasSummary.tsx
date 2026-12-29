import { useEffect, useRef, useState } from 'react';
import type { CalculusParams, IntegralResult, TangentLineResult } from '../../engine/calculus';
import type { DampingRegime, OscillatorMetrics, OscillatorSample } from '../../engine/oscillator';
import type { ProjectileMetrics, ProjectileSample } from '../../engine/projectile';

export const DEFAULT_SUMMARY_THROTTLE_MS = 1000;

export interface AccessibleCanvasSummaryProps {
  /** Stable DOM id referenced by the foreground <canvas> aria-describedby attribute. */
  id: string;
  /** Natural Italian plain-text summary describing the plotted graph and computed metrics. */
  summary?: string;
  /** Optional lazy summary builder evaluated only when a DOM commit is needed. */
  getSummary?: () => string;
  /** Whether a 60fps simulation animation is currently playing. */
  isPlaying?: boolean;
  /** Minimum interval in milliseconds between DOM text commits while playing. Defaults to 1000ms. */
  throttleMs?: number;
  /** Optional key that forces an immediate flush when parameters, view mode, or reset state change. */
  flushKey?: string | number;
}

/**
 * Normalizes -0 and formats a numeric value consistently for screen-reader summaries.
 */
export function formatSummaryNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) {
    return 'non definito';
  }
  const rounded = Number(value.toFixed(decimals));
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return normalized.toFixed(decimals);
}

/**
 * Formats a numeric metric with an optional unit (e.g. "12.50 m", "9.81 m/s").
 */
export function formatSummaryMetric(value: number, unit = '', decimals = 2): string {
  const formatted = formatSummaryNumber(value, decimals);
  if (formatted === 'non definito' || !unit) {
    return formatted;
  }
  return `${formatted} ${unit}`;
}

export interface ProjectileCanvasSummaryInput {
  metrics: ProjectileMetrics;
  dragCoeff: number;
  currentSample: ProjectileSample | null;
}

export function buildProjectileCanvasSummary({
  metrics,
  dragCoeff,
  currentSample,
}: ProjectileCanvasSummaryInput): string {
  const dragText =
    dragCoeff > 0
      ? `Attrito aerodinamico attivo (k = ${formatSummaryMetric(dragCoeff, '1/m', 3)}).`
      : 'Caso ideale senza attrito.';

  const parts = [
    `Gittata ${formatSummaryMetric(metrics.range, 'm')}, altezza massima Hmax ${formatSummaryMetric(metrics.maxHeight, 'm')}, tempo di volo ${formatSummaryMetric(metrics.flightTime, 's')}, velocità di impatto ${formatSummaryMetric(metrics.impactSpeed, 'm/s')}.`,
    dragText,
  ];

  if (currentSample) {
    parts.push(
      `Stato attuale: tempo ${formatSummaryMetric(currentSample.t, 's')}, posizione x = ${formatSummaryMetric(currentSample.x, 'm')}, y = ${formatSummaryMetric(currentSample.y, 'm')}, velocità ${formatSummaryMetric(currentSample.speed, 'm/s')} (vx = ${formatSummaryMetric(currentSample.vx, 'm/s')}, vy = ${formatSummaryMetric(currentSample.vy, 'm/s')}).`,
    );
  }

  return parts.join(' ');
}

const OSCILLATOR_REGIME_LABELS: Record<DampingRegime, string> = {
  undamped: 'non smorzato',
  underdamped: 'sottocritico',
  'critically-damped': 'critico',
  overdamped: 'sovracritico',
};

export interface OscillatorCanvasSummaryInput {
  viewMode: 'time' | 'phase';
  metrics: OscillatorMetrics;
  currentSample: OscillatorSample | null;
}

export function buildOscillatorCanvasSummary({
  viewMode,
  metrics,
  currentSample,
}: OscillatorCanvasSummaryInput): string {
  const viewText =
    viewMode === 'time'
      ? 'Vista nel tempo x(t).'
      : 'Vista ritratto di fase v rispetto a x.';

  const regimeLabel = OSCILLATOR_REGIME_LABELS[metrics.regime];
  const metricItems = [
    `Regime ${regimeLabel}`,
    `pulsazione naturale ${formatSummaryMetric(metrics.naturalOmega, 'rad/s')}`,
    `periodo naturale ${formatSummaryMetric(metrics.naturalPeriod, 's')}`,
  ];

  if (metrics.dampedPeriod !== null && Number.isFinite(metrics.dampedPeriod)) {
    metricItems.push(`periodo smorzato ${formatSummaryMetric(metrics.dampedPeriod, 's')}`);
  }

  metricItems.push(`energia iniziale ${formatSummaryMetric(metrics.initialEnergy, 'J')}`);

  const parts = [viewText, `${metricItems.join(', ')}.`];

  if (currentSample) {
    parts.push(
      `Stato attuale: tempo ${formatSummaryMetric(currentSample.t, 's')}, posizione x = ${formatSummaryMetric(currentSample.x, 'm')}, velocità v = ${formatSummaryMetric(currentSample.v, 'm/s')}.`,
    );
  }

  return parts.join(' ');
}

const RIEMANN_METHOD_SUMMARY_LABELS: Record<CalculusParams['riemannMethod'], string> = {
  left: 'sinistra',
  right: 'destra',
  midpoint: 'punto medio',
  trapezoid: 'trapezi',
};

export function computeCalculusSecondDerivative(params: CalculusParams, x: number): number {
  const safeX = Number.isFinite(x) ? x : 0;
  const a = Number.isFinite(params.a) ? params.a : 0;
  const b = Number.isFinite(params.b) ? params.b : 0;

  switch (params.functionId) {
    case 'polynomial':
      return 6 * a * safeX + 2 * b;
    case 'trig':
      return -a * b * b * Math.sin(b * safeX);
    case 'exponential':
      return a * b * b * Math.exp(b * safeX);
    case 'rational': {
      const b2 = b * b;
      const bx = b * safeX;
      const denom = 1 + bx * bx;
      return (2 * a * b2 * (3 * b2 * safeX * safeX - 1)) / (denom * denom * denom);
    }
  }
}

export function getCalculusConcavityLabel(secondDerivative: number): string {
  if (!Number.isFinite(secondDerivative)) {
    return 'non definita';
  }
  if (secondDerivative > 1e-4) {
    return 'convessa';
  }
  if (secondDerivative < -1e-4) {
    return 'concava';
  }
  return 'flesso';
}

export interface CalculusCanvasSummaryInput {
  params: CalculusParams;
  tangent: TangentLineResult;
  integral: IntegralResult;
  secondDerivative: number;
  showTangent: boolean;
  showRiemann: boolean;
  showDerivative: boolean;
}

export function buildCalculusCanvasSummary({
  params,
  tangent,
  integral,
  secondDerivative,
  showTangent,
  showRiemann,
  showDerivative,
}: CalculusCanvasSummaryInput): string {
  const concavityLabel = getCalculusConcavityLabel(secondDerivative);
  const activeLayers: string[] = ['funzione f(x)'];
  if (showTangent) {
    activeLayers.push('retta tangente');
  }
  if (showRiemann) {
    activeLayers.push('partizioni di Riemann');
  }
  if (showDerivative) {
    activeLayers.push("derivata f'(x)");
  }

  const methodLabel = RIEMANN_METHOD_SUMMARY_LABELS[params.riemannMethod];

  return [
    `Punto x₀ = ${formatSummaryNumber(tangent.x0)}, f(x₀) = ${formatSummaryNumber(tangent.y0)}, pendenza f'(x₀) = ${formatSummaryNumber(tangent.slope)}, concavità ${concavityLabel}.`,
    `Livelli visivi attivi: ${activeLayers.join(', ')}.`,
    `Metodo di Riemann: ${methodLabel} (n = ${params.riemannCount}), area approssimata Sₙ = ${formatSummaryNumber(integral.approximateArea)}, integrale esatto = ${formatSummaryNumber(integral.exactArea)}.`,
  ].join(' ');
}

/**
 * Visually hidden (sr-only) description linked to a simulation <canvas> via aria-describedby.
 * Intentionally omits aria-live so 60fps playback never floods screen-reader speech queues,
 * throttling DOM text updates to at most once per throttleMs while playing and flushing
 * immediately on pause, seek, reset, or parameter changes.
 */
export function AccessibleCanvasSummary({
  id,
  summary,
  getSummary,
  isPlaying = false,
  throttleMs = DEFAULT_SUMMARY_THROTTLE_MS,
  flushKey,
}: AccessibleCanvasSummaryProps) {
  const hasGetSummary = getSummary !== undefined;
  const isInitializedRef = useRef(false);
  const displayedSummaryRef = useRef('');
  const [, setCommitTick] = useState(0);

  const latestSummaryRef = useRef<string | undefined>(summary);
  latestSummaryRef.current = summary;
  const latestGetSummaryRef = useRef<(() => string) | undefined>(getSummary);
  latestGetSummaryRef.current = getSummary;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const prevFlushKeyRef = useRef(flushKey);
  const lastCommitTimeRef = useRef<number>(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushKeyChanged = !Object.is(flushKey, prevFlushKeyRef.current);
  const shouldFlushImmediately = !isPlaying || flushKeyChanged || throttleMs <= 0;

  let renderedSummary: string;
  if (shouldFlushImmediately || !isInitializedRef.current) {
    renderedSummary = hasGetSummary ? getSummary() : (summary ?? '');
    displayedSummaryRef.current = renderedSummary;
    isInitializedRef.current = true;
    lastCommitTimeRef.current = Date.now();
  } else {
    renderedSummary = displayedSummaryRef.current;
  }

  // Keep per-frame values out of useEffect dependencies when using lazy getSummary
  // so 60fps playback does not re-run this effect every animation frame.
  const effectSummaryDep = hasGetSummary ? undefined : summary;

  useEffect(() => {
    const didFlushKeyChange = !Object.is(flushKey, prevFlushKeyRef.current);
    prevFlushKeyRef.current = flushKey;

    const clearPendingTimer = () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const resolveLatestSummary = () =>
      latestGetSummaryRef.current
        ? latestGetSummaryRef.current()
        : (latestSummaryRef.current ?? '');

    if (!isPlaying || throttleMs <= 0) {
      clearPendingTimer();
      lastCommitTimeRef.current = Date.now();
      if (!hasGetSummary) {
        displayedSummaryRef.current = summary ?? '';
      }
      return;
    }

    if (hasGetSummary) {
      clearPendingTimer();

      const scheduleLazyTick = (delay: number) => {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          if (!isPlayingRef.current) {
            return;
          }
          lastCommitTimeRef.current = Date.now();
          const nextSummary = resolveLatestSummary();
          if (displayedSummaryRef.current !== nextSummary) {
            displayedSummaryRef.current = nextSummary;
            setCommitTick((tick) => tick + 1);
          }
          scheduleLazyTick(throttleMs);
        }, delay);
      };

      if (didFlushKeyChange) {
        lastCommitTimeRef.current = Date.now();
        scheduleLazyTick(throttleMs);
        return;
      }

      const elapsed = Date.now() - lastCommitTimeRef.current;
      const initialDelay = elapsed >= throttleMs ? throttleMs : throttleMs - elapsed;
      scheduleLazyTick(initialDelay);
      return;
    }

    const currentSummary = summary ?? '';

    if (didFlushKeyChange) {
      clearPendingTimer();
      lastCommitTimeRef.current = Date.now();
      displayedSummaryRef.current = currentSummary;
      return;
    }

    if (currentSummary === displayedSummaryRef.current) {
      return;
    }

    const now = Date.now();
    const elapsed = now - lastCommitTimeRef.current;

    if (elapsed >= throttleMs) {
      clearPendingTimer();
      lastCommitTimeRef.current = now;
      displayedSummaryRef.current = currentSummary;
      setCommitTick((tick) => tick + 1);
      return;
    }

    if (timerRef.current === null) {
      const remaining = throttleMs - elapsed;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        lastCommitTimeRef.current = Date.now();
        const nextSummary = resolveLatestSummary();
        if (displayedSummaryRef.current !== nextSummary) {
          displayedSummaryRef.current = nextSummary;
          setCommitTick((tick) => tick + 1);
        }
      }, remaining);
    }
  }, [effectSummaryDep, hasGetSummary, isPlaying, throttleMs, flushKey]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return (
    <div id={id} className="sr-only">
      {renderedSummary}
    </div>
  );
}
