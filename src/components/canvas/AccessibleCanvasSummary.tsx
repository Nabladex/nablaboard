import { useEffect, useRef, useState } from 'react';
import type { CalculusParams, IntegralResult, TangentLineResult } from '../../engine/calculus';
import type { DampingRegime, OscillatorMetrics, OscillatorSample } from '../../engine/oscillator';
import type { ProjectileMetrics, ProjectileSample } from '../../engine/projectile';

export const DEFAULT_SUMMARY_THROTTLE_MS = 1000;

export interface AccessibleCanvasSummaryProps {
  /** Stable DOM id referenced by the foreground <canvas> aria-describedby attribute. */
  id: string;
  /** Natural Italian plain-text summary describing the plotted graph and computed metrics. */
  summary: string;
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
  isPlaying = false,
  throttleMs = DEFAULT_SUMMARY_THROTTLE_MS,
  flushKey,
}: AccessibleCanvasSummaryProps) {
  const displayedSummaryRef = useRef(summary);
  const [, setCommitTick] = useState(0);
  const latestSummaryRef = useRef(summary);
  latestSummaryRef.current = summary;

  const prevFlushKeyRef = useRef(flushKey);
  const lastCommitTimeRef = useRef<number>(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushKeyChanged = !Object.is(flushKey, prevFlushKeyRef.current);
  const shouldFlushImmediately = !isPlaying || flushKeyChanged || throttleMs <= 0;
  const renderedSummary = shouldFlushImmediately ? summary : displayedSummaryRef.current;

  useEffect(() => {
    const didFlushKeyChange = !Object.is(flushKey, prevFlushKeyRef.current);
    prevFlushKeyRef.current = flushKey;

    if (!isPlaying || didFlushKeyChange || throttleMs <= 0) {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      lastCommitTimeRef.current = Date.now();
      displayedSummaryRef.current = summary;
      return;
    }

    if (summary === displayedSummaryRef.current) {
      return;
    }

    const now = Date.now();
    const elapsed = now - lastCommitTimeRef.current;

    if (elapsed >= throttleMs) {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      lastCommitTimeRef.current = now;
      displayedSummaryRef.current = summary;
      setCommitTick((tick) => tick + 1);
      return;
    }

    if (timerRef.current === null) {
      const remaining = throttleMs - elapsed;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        lastCommitTimeRef.current = Date.now();
        if (displayedSummaryRef.current !== latestSummaryRef.current) {
          displayedSummaryRef.current = latestSummaryRef.current;
          setCommitTick((tick) => tick + 1);
        }
      }, remaining);
    }
  }, [summary, isPlaying, throttleMs, flushKey]);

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
