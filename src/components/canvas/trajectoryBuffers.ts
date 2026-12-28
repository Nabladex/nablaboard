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
 * Appends a contiguous slice `[startIdx..endIdx]` (inclusive) of pre-projected vertices
 * from a flat `[px, py, ...]` buffer to the current path on `ctx`.
 */
export function traceProjectedPathSlice(
  ctx: CanvasRenderingContext2D,
  buffer: Float32Array,
  startIdx: number,
  endIdx: number,
): boolean {
  const pointCount = buffer.length >> 1;
  if (pointCount <= 0) {
    return false;
  }
  const clampedStart = Math.max(0, startIdx);
  const clampedEnd = Math.min(endIdx, pointCount - 1);
  if (clampedStart > clampedEnd) {
    return false;
  }
  const startOffset = clampedStart * 2;
  ctx.moveTo(buffer[startOffset], buffer[startOffset + 1]);
  for (let i = clampedStart + 1; i <= clampedEnd; i++) {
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

export interface ProgressiveTrailDrawOptions {
  projectedBuffer: Float32Array;
  lastIdx: number;
  width: number;
  height: number;
  dpr: number;
  topOffset?: number;
  strokeStyle: string;
  lineWidth: number;
  curPx?: number;
  curPy?: number;
}

interface TrailInvalidationKey {
  projectedBuffer: Float32Array;
  width: number;
  height: number;
  dpr: number;
  topOffset: number;
  strokeStyle: string;
  lineWidth: number;
}

/**
 * Retains committed trajectory trail segments (`0..lastIdx`) on a detached offscreen
 * `<canvas>` so forward playback strokes only newly traversed vertices in O(delta)
 * and composites onto the foreground canvas with a single `drawImage` blit.
 */
export class ProgressiveTrailBuffer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private key: TrailInvalidationKey | null = null;
  private prevLastIdx = -1;

  private ensureContext(): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null {
    if (!this.canvas) {
      if (typeof document === 'undefined') {
        return null;
      }
      this.canvas = document.createElement('canvas');
    }
    if (!this.ctx) {
      try {
        this.ctx = this.canvas.getContext('2d');
      } catch {
        this.ctx = null;
      }
    }
    if (!this.ctx) {
      return null;
    }
    return { canvas: this.canvas, ctx: this.ctx };
  }

  private matchesKey(
    projectedBuffer: Float32Array,
    width: number,
    height: number,
    dpr: number,
    topOffset: number,
    strokeStyle: string,
    lineWidth: number,
  ): boolean {
    const k = this.key;
    return (
      k !== null &&
      k.projectedBuffer === projectedBuffer &&
      k.width === width &&
      k.height === height &&
      k.dpr === dpr &&
      k.topOffset === topOffset &&
      k.strokeStyle === strokeStyle &&
      k.lineWidth === lineWidth
    );
  }

  private drawFallback(
    targetCtx: CanvasRenderingContext2D,
    projectedBuffer: Float32Array,
    clampedLastIdx: number,
    dpr: number,
    topOffset: number,
    strokeStyle: string,
    lineWidth: number,
    curPx?: number,
    curPy?: number,
  ): void {
    targetCtx.save();
    targetCtx.setTransform(dpr, 0, 0, dpr, 0, topOffset * dpr);
    targetCtx.strokeStyle = strokeStyle;
    targetCtx.lineWidth = lineWidth;
    targetCtx.lineJoin = 'round';
    targetCtx.lineCap = 'round';
    targetCtx.globalAlpha = 1;
    targetCtx.beginPath();
    const started = traceProjectedPath(targetCtx, projectedBuffer, clampedLastIdx + 1);
    if (curPx !== undefined && curPy !== undefined) {
      if (started) {
        targetCtx.lineTo(curPx, curPy);
      } else {
        targetCtx.moveTo(curPx, curPy);
      }
    }
    targetCtx.stroke();
    targetCtx.restore();
  }

  draw(targetCtx: CanvasRenderingContext2D, options: ProgressiveTrailDrawOptions): void {
    const {
      projectedBuffer,
      lastIdx,
      width,
      height,
      dpr,
      topOffset = 0,
      strokeStyle,
      lineWidth,
      curPx,
      curPy,
    } = options;

    if (width <= 0 || height <= 0) {
      return;
    }

    const maxValidIdx = (projectedBuffer.length >> 1) - 1;
    const clampedLastIdx = Math.min(lastIdx, maxValidIdx);

    const offscreen = this.ensureContext();
    if (!offscreen) {
      this.drawFallback(
        targetCtx,
        projectedBuffer,
        clampedLastIdx,
        dpr,
        topOffset,
        strokeStyle,
        lineWidth,
        curPx,
        curPy,
      );
      return;
    }

    const { canvas: offCanvas, ctx: offCtx } = offscreen;
    const keyMatches = this.matchesKey(
      projectedBuffer,
      width,
      height,
      dpr,
      topOffset,
      strokeStyle,
      lineWidth,
    );

    if (!keyMatches || clampedLastIdx < this.prevLastIdx) {
      syncCanvasDimensions(offCanvas, width, height, dpr);
      offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      offCtx.clearRect(0, 0, width, height);
      this.key = {
        projectedBuffer,
        width,
        height,
        dpr,
        topOffset,
        strokeStyle,
        lineWidth,
      };
      if (clampedLastIdx >= 1) {
        offCtx.save();
        offCtx.setTransform(dpr, 0, 0, dpr, 0, topOffset * dpr);
        offCtx.strokeStyle = strokeStyle;
        offCtx.lineWidth = lineWidth;
        offCtx.lineJoin = 'round';
        offCtx.lineCap = 'round';
        offCtx.globalAlpha = 1;
        offCtx.beginPath();
        traceProjectedPathSlice(offCtx, projectedBuffer, 0, clampedLastIdx);
        offCtx.stroke();
        offCtx.restore();
      }
      this.prevLastIdx = clampedLastIdx;
    } else if (clampedLastIdx > this.prevLastIdx) {
      const startIdx = Math.max(0, this.prevLastIdx);
      if (clampedLastIdx > startIdx) {
        offCtx.save();
        offCtx.setTransform(dpr, 0, 0, dpr, 0, topOffset * dpr);
        offCtx.strokeStyle = strokeStyle;
        offCtx.lineWidth = lineWidth;
        offCtx.lineJoin = 'round';
        offCtx.lineCap = 'round';
        offCtx.globalAlpha = 1;
        offCtx.beginPath();
        traceProjectedPathSlice(offCtx, projectedBuffer, startIdx, clampedLastIdx);
        offCtx.stroke();
        offCtx.restore();
      }
      this.prevLastIdx = clampedLastIdx;
    }

    // Blit retained committed trail onto foreground canvas
    if (clampedLastIdx >= 0) {
      targetCtx.save();
      targetCtx.globalAlpha = 1;
      targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      targetCtx.drawImage(offCanvas, 0, 0, width, height);
      targetCtx.restore();

      // Draw transient interpolated tip segment on foreground canvas only
      if (curPx !== undefined && curPy !== undefined) {
        const lastOffset = clampedLastIdx * 2;
        const lastPx = projectedBuffer[lastOffset];
        const lastPy = projectedBuffer[lastOffset + 1];
        if (lastPx !== curPx || lastPy !== curPy) {
          targetCtx.save();
          targetCtx.setTransform(dpr, 0, 0, dpr, 0, topOffset * dpr);
          targetCtx.strokeStyle = strokeStyle;
          targetCtx.lineWidth = lineWidth;
          targetCtx.lineJoin = 'round';
          targetCtx.lineCap = 'round';
          targetCtx.globalAlpha = 1;
          targetCtx.beginPath();
          targetCtx.moveTo(lastPx, lastPy);
          targetCtx.lineTo(curPx, curPy);
          targetCtx.stroke();
          targetCtx.restore();
        }
      }
    }
  }

  reset(): void {
    this.key = null;
    this.prevLastIdx = -1;
  }

  dispose(): void {
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
      this.canvas = null;
    }
    this.ctx = null;
    this.key = null;
    this.prevLastIdx = -1;
  }
}
