import type { OscillatorSample } from '../../engine/oscillator';
import type { ProjectileSample } from '../../engine/projectile';
import { worldToCanvasX, worldToCanvasY, type Viewport } from './viewport';

/**
 * Finds the sample with the maximum vertical displacement `y`.
 */
export function findPeakSample(samples: readonly ProjectileSample[]): ProjectileSample | null {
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

/**
 * Computes the peak speed across all projectile samples, floored at 1 m/s
 * to keep velocity arrow scaling well-conditioned.
 */
export function computeMaxSpeed(samples: readonly ProjectileSample[]): number {
  let maxSpeed = 1;
  for (let i = 0; i < samples.length; i++) {
    const speed = samples[i].speed;
    if (speed > maxSpeed) {
      maxSpeed = speed;
    }
  }
  return maxSpeed;
}

/**
 * Binary search returning the greatest index `i` such that `samples[i].t <= time`.
 * Returns `-1` when `samples` is empty or `time < samples[0].t`.
 */
export function findLastSampleIndexAtOrBefore(
  samples: readonly { readonly t: number }[],
  time: number,
): number {
  const len = samples.length;
  if (len === 0 || time < samples[0].t) {
    return -1;
  }
  if (time >= samples[len - 1].t) {
    return len - 1;
  }

  let lo = 0;
  let hi = len - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].t <= time) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

/**
 * Projects projectile trajectory `(x, y)` coordinates into a flat `[px0, py0, px1, py1, ...]`
 * Float32Array buffer without allocating intermediate `{ px, py }` objects.
 */
export function projectProjectileSamples(
  samples: readonly ProjectileSample[],
  viewport: Viewport,
): Float32Array {
  const count = samples.length;
  const buffer = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const pt = samples[i];
    const offset = i * 2;
    buffer[offset] = worldToCanvasX(viewport, pt.x);
    buffer[offset + 1] = worldToCanvasY(viewport, pt.y);
  }
  return buffer;
}

/**
 * Projects oscillator time-domain `(t, x)` coordinates into a flat Float32Array buffer.
 */
export function projectOscillatorTimeSamples(
  samples: readonly OscillatorSample[],
  viewport: Viewport,
): Float32Array {
  const count = samples.length;
  const buffer = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const pt = samples[i];
    const offset = i * 2;
    buffer[offset] = worldToCanvasX(viewport, pt.t);
    buffer[offset + 1] = worldToCanvasY(viewport, pt.x);
  }
  return buffer;
}

/**
 * Projects oscillator phase-portrait `(x, v)` coordinates into a flat Float32Array buffer.
 */
export function projectOscillatorPhaseSamples(
  samples: readonly OscillatorSample[],
  viewport: Viewport,
): Float32Array {
  const count = samples.length;
  const buffer = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const pt = samples[i];
    const offset = i * 2;
    buffer[offset] = worldToCanvasX(viewport, pt.x);
    buffer[offset + 1] = worldToCanvasY(viewport, pt.v);
  }
  return buffer;
}

/**
 * Appends `pointCount` pre-projected vertices from a flat `[px, py, ...]` buffer
 * to the current path on `ctx` without allocating temporary objects.
 */
export function traceProjectedPath(
  ctx: CanvasRenderingContext2D,
  buffer: Float32Array,
  pointCount: number,
): boolean {
  const maxPoints = Math.min(pointCount, buffer.length >> 1);
  if (maxPoints <= 0) {
    return false;
  }
  ctx.moveTo(buffer[0], buffer[1]);
  for (let i = 1; i < maxPoints; i++) {
    const offset = i * 2;
    ctx.lineTo(buffer[offset], buffer[offset + 1]);
  }
  return true;
}

/**
 * Synchronizes backing-store dimensions on a canvas element to match logical CSS size and DPR.
 */
export function syncCanvasDimensions(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  dpr: number,
): void {
  const targetW = Math.max(1, Math.round(width * dpr));
  const targetH = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
}
