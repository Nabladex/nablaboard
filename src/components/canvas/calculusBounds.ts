/**
 * Pure vertical-bounds helpers for CalculusCanvas.
 *
 * Splitting the base extrema scan over curve samples and Riemann partitions
 * from the O(1) merge with `tangent.y0` lets CalculusCanvas memoize the scan
 * across tangent-point drags that stay within the active domain.
 */

import type {
  CalculusSamplePoint,
  CalculusSimulationResult,
  RiemannPartition,
} from '../../engine/calculus';

export interface BaseYExtrema {
  rawMin: number;
  rawMax: number;
}

export interface YBounds {
  minY: number;
  maxY: number;
}

const MAX_ABS = 40;

/**
 * Scans curve samples and Riemann partitions (seeded with 0) to compute
 * raw vertical extrema without reading `tangent.y0`.
 */
export function computeBaseYExtrema(
  samples: readonly CalculusSamplePoint[],
  partitions: readonly RiemannPartition[],
  showDerivative: boolean,
): BaseYExtrema {
  let rawMin = 0;
  let rawMax = 0;

  for (const s of samples) {
    if (Number.isFinite(s.y)) {
      if (s.y < rawMin) rawMin = s.y;
      if (s.y > rawMax) rawMax = s.y;
    }
    if (showDerivative && Number.isFinite(s.derivative)) {
      if (s.derivative < rawMin) rawMin = s.derivative;
      if (s.derivative > rawMax) rawMax = s.derivative;
    }
  }

  for (const p of partitions) {
    if (Number.isFinite(p.height)) {
      if (p.height < rawMin) rawMin = p.height;
      if (p.height > rawMax) rawMax = p.height;
    }
    if (Number.isFinite(p.yLeft)) {
      if (p.yLeft < rawMin) rawMin = p.yLeft;
      if (p.yLeft > rawMax) rawMax = p.yLeft;
    }
    if (Number.isFinite(p.yRight)) {
      if (p.yRight < rawMin) rawMin = p.yRight;
      if (p.yRight > rawMax) rawMax = p.yRight;
    }
  }

  return { rawMin, rawMax };
}

/**
 * Merges `tangentY0` into precomputed base extrema in O(1), then applies
 * vertical clamping (`MAX_ABS = 40`), minimum-span expansion, and padding.
 */
export function finalizeYBounds(baseExtrema: BaseYExtrema, tangentY0: number): YBounds {
  const rawMin = Number.isFinite(tangentY0)
    ? Math.min(baseExtrema.rawMin, tangentY0)
    : baseExtrema.rawMin;
  const rawMax = Number.isFinite(tangentY0)
    ? Math.max(baseExtrema.rawMax, tangentY0)
    : baseExtrema.rawMax;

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

/**
 * Full Y-bounds calculation composing the base scan and tangent merge.
 */
export function computeYBounds(
  simulation: CalculusSimulationResult,
  showDerivative: boolean,
): YBounds {
  const baseExtrema = computeBaseYExtrema(
    simulation.samples,
    simulation.integral.partitions,
    showDerivative,
  );
  return finalizeYBounds(baseExtrema, simulation.tangent.y0);
}
