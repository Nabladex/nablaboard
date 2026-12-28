/**
 * Pure physics engine for Projectile Motion (Moto Parabolico), with optional
 * quadratic aerodynamic drag: a_drag = -k * |v| * v (where k = c / m >= 0).
 *
 * RULE: Pure, deterministic TypeScript only. Zero UI/DOM dependencies.
 */

import { createRk4Scratch, rk4StepInPlace } from './integrators';
import type { ParameterDefinition, SimulationPreset } from './types';

export interface ProjectileParams {
  /** Initial launch speed (m/s), >= 0. */
  v0: number;
  /** Launch angle relative to horizontal (degrees), 0..90. */
  angleDeg: number;
  /** Initial height above ground (m), >= 0. */
  y0: number;
  /** Gravitational acceleration g (m/s²). Default 9.81. */
  gravity: number;
  /** Normalized quadratic drag coefficient k = c / m (1/m), >= 0. */
  dragCoeff: number;
}

export interface ProjectileSample {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  ax: number;
  ay: number;
}

export interface ProjectileMetrics {
  range: number;
  maxHeight: number;
  timeToPeak: number;
  flightTime: number;
  impactSpeed: number;
  /** Velocity angle at impact relative to horizontal (degrees, typically <= 0). */
  impactAngleDeg: number;
}

export interface ProjectileSimulationOptions {
  /** Fixed integration time step in seconds. When omitted, chosen adaptively. */
  dt?: number;
  /** Safety cap on integration iterations to prevent infinite loops. */
  maxSteps?: number;
}

export interface ProjectileSimulationResult {
  samples: ProjectileSample[];
  metrics: ProjectileMetrics;
  truncated: boolean;
}

const DEFAULT_MAX_STEPS = 20_000;
const DEFAULT_TARGET_STEPS = 500;
const DEFAULT_MIN_DT = 1e-4;
const DEFAULT_MAX_DT = 0.25;
const DEFAULT_EXPLICIT_MAX_DT = 0.01;
const DRAG_STABILITY_FACTOR = 0.15;
const MAX_DEFAULT_DRAG_SAMPLES = 600;
const TRIG_EPSILON = 1e-12;

function fastHypot(vx: number, vy: number): number {
  const sq = vx * vx + vy * vy;
  if (sq > 0 && Number.isFinite(sq)) {
    return Math.sqrt(sq);
  }
  if (vx === 0 && vy === 0) {
    return 0;
  }
  return Math.hypot(vx, vy);
}

function compactSamples(
  samples: ProjectileSample[],
  peakSampleIndex: number,
): number {
  let write = 1;
  let nextPeakIndex = peakSampleIndex === 0 ? 0 : -1;
  for (let read = 1; read < samples.length; read++) {
    if (read === peakSampleIndex || (read & 1) === 0) {
      if (read === peakSampleIndex) {
        nextPeakIndex = write;
      }
      samples[write++] = samples[read];
    }
  }
  samples.length = write;
  return nextPeakIndex;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeParams(params: ProjectileParams): {
  v0: number;
  angleDeg: number;
  y0: number;
  gravity: number;
  dragCoeff: number;
  vx0: number;
  vy0: number;
} {
  const v0 = Math.max(0, Number.isFinite(params.v0) ? params.v0 : 0);
  const angleDeg = clamp(
    Number.isFinite(params.angleDeg) ? params.angleDeg : 0,
    0,
    90,
  );
  const y0 = Math.max(0, Number.isFinite(params.y0) ? params.y0 : 0);
  const gravity = Math.max(
    0,
    Number.isFinite(params.gravity) ? params.gravity : 9.81,
  );
  const dragCoeff = Math.max(
    0,
    Number.isFinite(params.dragCoeff) ? params.dragCoeff : 0,
  );

  const angleRad = toRad(angleDeg);
  const rawCos = Math.cos(angleRad);
  const rawSin = Math.sin(angleRad);
  const cosTheta = Math.abs(rawCos) < TRIG_EPSILON ? 0 : rawCos;
  const sinTheta = Math.abs(rawSin) < TRIG_EPSILON ? 0 : rawSin;

  return {
    v0,
    angleDeg,
    y0,
    gravity,
    dragCoeff,
    vx0: normalizeZero(v0 * cosTheta),
    vy0: normalizeZero(v0 * sinTheta),
  };
}

function makeSample(
  t: number,
  x: number,
  y: number,
  vx: number,
  vy: number,
  gravity: number,
  dragCoeff: number,
): ProjectileSample {
  const speed = fastHypot(vx, vy);
  let ax = 0;
  let ay = normalizeZero(-gravity);
  if (dragCoeff > 0 && speed !== 0) {
    const dragFactor = -dragCoeff * speed;
    ax = normalizeZero(dragFactor * vx);
    ay = normalizeZero(-gravity + dragFactor * vy);
  }
  return {
    t: normalizeZero(t),
    x: normalizeZero(x),
    y: normalizeZero(y),
    vx: normalizeZero(vx),
    vy: normalizeZero(vy),
    speed: normalizeZero(speed),
    ax,
    ay,
  };
}

function computeImpactAngleDeg(vx: number, vy: number): number {
  const speed = Math.hypot(vx, vy);
  if (speed < TRIG_EPSILON) {
    return 0;
  }
  return normalizeZero(toDeg(Math.atan2(vy, vx)));
}

/**
 * Computes exact analytical projectile motion metrics without air drag
 * (supports y0 >= 0 and all launch angles in [0, 90] degrees).
 */
export function computeIdealProjectileMetrics(
  params: ProjectileParams,
): ProjectileMetrics {
  const { v0, y0, gravity, vx0, vy0 } = sanitizeParams(params);

  if (gravity <= 0 || (vy0 <= 0 && y0 <= 0)) {
    return {
      range: 0,
      maxHeight: y0,
      timeToPeak: 0,
      flightTime: 0,
      impactSpeed: v0,
      impactAngleDeg: computeImpactAngleDeg(vx0, vy0),
    };
  }

  const timeToPeak = vy0 > 0 ? vy0 / gravity : 0;
  const maxHeight = y0 + (vy0 > 0 ? (vy0 * vy0) / (2 * gravity) : 0);
  const discriminant = Math.max(0, vy0 * vy0 + 2 * gravity * y0);
  const flightTime = (vy0 + Math.sqrt(discriminant)) / gravity;
  const range = normalizeZero(vx0 * flightTime);
  const vyImpact = vy0 - gravity * flightTime;
  const impactSpeed = Math.hypot(vx0, vyImpact);

  return {
    range,
    maxHeight: normalizeZero(maxHeight),
    timeToPeak: normalizeZero(timeToPeak),
    flightTime: normalizeZero(flightTime),
    impactSpeed: normalizeZero(impactSpeed),
    impactAngleDeg: computeImpactAngleDeg(vx0, vyImpact),
  };
}

/**
 * Samples the exact ideal (zero-drag) parabolic trajectory uniformly in time
 * from t = 0 to t = flightTime. Useful for dashed reference overlays on Canvas.
 */
export function sampleIdealTrajectory(
  params: ProjectileParams,
  steps: number = 100,
): ProjectileSample[] {
  const { y0, gravity, vx0, vy0 } = sanitizeParams(params);
  const metrics = computeIdealProjectileMetrics(params);
  const count = Math.max(1, Math.floor(Number.isFinite(steps) ? steps : 100));

  if (metrics.flightTime <= 0) {
    return [makeSample(0, 0, y0, vx0, vy0, gravity, 0)];
  }

  const samples: ProjectileSample[] = [];
  for (let i = 0; i <= count; i++) {
    const t = (metrics.flightTime * i) / count;
    const x = vx0 * t;
    const rawY = y0 + vy0 * t - 0.5 * gravity * t * t;
    const y = i === count ? 0 : Math.max(0, rawY);
    const vx = vx0;
    const vy = vy0 - gravity * t;
    samples.push(makeSample(t, x, y, vx, vy, gravity, 0));
  }

  return samples;
}

/**
 * Numerically simulates projectile motion with RK4 integration and optional
 * quadratic aerodynamic drag (a_drag = -k * |v| * v).
 *
 * Uses linear interpolation to locate the exact impact point at y = 0.
 */
export function simulateProjectile(
  params: ProjectileParams,
  options?: ProjectileSimulationOptions,
): ProjectileSimulationResult {
  const { v0, y0, gravity, dragCoeff, vx0, vy0 } = sanitizeParams(params);
  const initialSample = makeSample(0, 0, y0, vx0, vy0, gravity, dragCoeff);

  if (gravity <= 0 || (vy0 <= 0 && y0 <= 0)) {
    return {
      samples: [initialSample],
      metrics: {
        range: 0,
        maxHeight: y0,
        timeToPeak: 0,
        flightTime: 0,
        impactSpeed: v0,
        impactAngleDeg: computeImpactAngleDeg(vx0, vy0),
      },
      truncated: false,
    };
  }

  const ideal = computeIdealProjectileMetrics({
    v0,
    angleDeg: params.angleDeg,
    y0,
    gravity,
    dragCoeff: 0,
  });

  if (
    dragCoeff === 0 &&
    options?.dt === undefined &&
    options?.maxSteps === undefined
  ) {
    return {
      samples: sampleIdealTrajectory(params, 400),
      metrics: ideal,
      truncated: false,
    };
  }

  const isDefaultDragRun =
    dragCoeff > 0 &&
    options?.dt === undefined &&
    options?.maxSteps === undefined;

  const maxSteps =
    options?.maxSteps !== undefined && Number.isFinite(options.maxSteps) && options.maxSteps > 0
      ? Math.floor(options.maxSteps)
      : DEFAULT_MAX_STEPS;

  let dt: number;
  if (options?.dt !== undefined && Number.isFinite(options.dt) && options.dt > 0) {
    dt = options.dt;
  } else if (isDefaultDragRun) {
    const scaledDt = clamp(
      ideal.flightTime / DEFAULT_TARGET_STEPS,
      DEFAULT_MIN_DT,
      DEFAULT_MAX_DT,
    );
    const stabilityDt =
      v0 > 0 ? DRAG_STABILITY_FACTOR / (dragCoeff * v0) : Number.POSITIVE_INFINITY;
    dt = Math.max(DEFAULT_MIN_DT, Math.min(scaledDt, stabilityDt));
  } else {
    dt = clamp(ideal.flightTime / 400, DEFAULT_MIN_DT, DEFAULT_EXPLICIT_MAX_DT);
  }

  const derivative = (
    s: ArrayLike<number>,
    _t: number,
    out: Float64Array,
  ): void => {
    const vx = s[2];
    const vy = s[3];
    out[0] = vx;
    out[1] = vy;
    if (dragCoeff <= 0) {
      out[2] = 0;
      out[3] = -gravity;
      return;
    }
    const speed = fastHypot(vx, vy);
    if (speed === 0) {
      out[2] = 0;
      out[3] = -gravity;
      return;
    }
    const dragFactor = -dragCoeff * speed;
    out[2] = dragFactor * vx;
    out[3] = -gravity + dragFactor * vy;
  };

  let sampleStride = 1;
  if (isDefaultDragRun) {
    let estimatedFlightTime = ideal.flightTime;
    if (y0 > 0) {
      const terminalSpeed = Math.sqrt(gravity / dragCoeff);
      const estPeakY =
        vy0 > 0
          ? y0 + Math.log(1 + (dragCoeff * vy0 * vy0) / gravity) / (2 * dragCoeff)
          : y0;
      const terminalFallTime = terminalSpeed > 0 ? estPeakY / terminalSpeed : 0;
      if (terminalFallTime > estimatedFlightTime) {
        estimatedFlightTime = terminalFallTime;
      }
    }
    const estimatedSteps = Math.ceil(estimatedFlightTime / dt);
    sampleStride = Math.max(1, Math.ceil(estimatedSteps / (MAX_DEFAULT_DRAG_SAMPLES - 3)));
  }

  const samples: ProjectileSample[] = [initialSample];
  const scratch = createRk4Scratch(4);
  const peakState = isDefaultDragRun ? new Float64Array(4) : null;
  let state = new Float64Array(4);
  state[0] = 0;
  state[1] = y0;
  state[2] = vx0;
  state[3] = vy0;
  let nextState = new Float64Array(4);
  let t = 0;

  let maxHeight = y0;
  let timeToPeak = 0;
  let peakLocked = vy0 <= 0;
  let peakSampleIndex = peakLocked ? 0 : -1;
  let stepsSinceEmit = 0;
  let lastEmittedT = 0;
  let truncated = true;

  const pushDecimatedSample = (sample: ProjectileSample, isPeak: boolean): void => {
    if (samples.length >= MAX_DEFAULT_DRAG_SAMPLES - 1) {
      peakSampleIndex = compactSamples(samples, peakSampleIndex);
      sampleStride *= 2;
    }
    if (isPeak) {
      peakSampleIndex = samples.length;
    }
    samples.push(sample);
    lastEmittedT = sample.t;
    stepsSinceEmit = 0;
  };

  for (let step = 0; step < maxSteps; step++) {
    const prevT = t;
    const prevX = state[0];
    const prevY = state[1];
    const prevVx = state[2];
    const prevVy = state[3];

    rk4StepInPlace(state, nextState, t, dt, derivative, scratch);
    const nextT = prevT + dt;
    const nextX = nextState[0];
    const nextY = nextState[1];
    const nextVx = nextState[2];
    const nextVy = nextState[3];

    if (
      !Number.isFinite(nextX) ||
      !Number.isFinite(nextY) ||
      !Number.isFinite(nextVx) ||
      !Number.isFinite(nextVy)
    ) {
      break;
    }

    let forceEmitNextAsPeak = false;
    let pendingPeakSample: ProjectileSample | null = null;

    // Track peak height accurately when vertical velocity crosses zero.
    if (!peakLocked && prevVy >= 0 && nextVy <= 0) {
      const denom = prevVy - nextVy;
      const alphaPeak = denom > TRIG_EPSILON ? clamp(prevVy / denom, 0, 1) : 0;
      const peakT = prevT + alphaPeak * dt;
      if (isDefaultDragRun && peakState !== null) {
        if (alphaPeak > 0 && alphaPeak < 1) {
          rk4StepInPlace(state, peakState, prevT, alphaPeak * dt, derivative, scratch);
          const peakX = peakState[0];
          const peakY = peakState[1];
          const peakVx = peakState[2];
          const peakVy = peakState[3];
          if (
            Number.isFinite(peakX) &&
            Number.isFinite(peakY) &&
            Number.isFinite(peakVx) &&
            Number.isFinite(peakVy)
          ) {
            if (peakY >= maxHeight) {
              maxHeight = peakY;
              timeToPeak = peakT;
            }
            if (peakY > 0 && peakT > lastEmittedT) {
              pendingPeakSample = makeSample(
                peakT,
                peakX,
                peakY,
                peakVx,
                peakVy,
                gravity,
                dragCoeff,
              );
            }
          }
        } else if (alphaPeak === 0) {
          if (prevY >= maxHeight) {
            maxHeight = prevY;
            timeToPeak = prevT;
          }
          if (prevT > lastEmittedT) {
            pendingPeakSample = makeSample(
              prevT,
              prevX,
              prevY,
              prevVx,
              prevVy,
              gravity,
              dragCoeff,
            );
          } else {
            peakSampleIndex = samples.length - 1;
          }
        } else {
          if (nextY >= maxHeight) {
            maxHeight = nextY;
            timeToPeak = nextT;
          }
          forceEmitNextAsPeak = true;
        }
      } else {
        const peakY = prevY + alphaPeak * (prevVy + alphaPeak * 0.5 * (nextVy - prevVy)) * dt;
        if (peakY >= maxHeight) {
          maxHeight = peakY;
          timeToPeak = peakT;
        }
      }
      peakLocked = true;
    } else if (nextY > maxHeight) {
      maxHeight = nextY;
      timeToPeak = nextT;
    }

    if (nextY <= 0) {
      const denom = prevY - nextY;
      let alpha = denom > TRIG_EPSILON ? clamp(prevY / denom, 0, 1) : 1;
      let impactT = prevT + alpha * dt;
      let impactX = prevX + alpha * (nextX - prevX);
      let impactVx = prevVx + alpha * (nextVx - prevVx);
      let impactVy = prevVy + alpha * (nextVy - prevVy);

      if (isDefaultDragRun && peakState !== null && alpha > 0 && alpha < 1) {
        for (let iter = 0; iter < 2; iter++) {
          rk4StepInPlace(state, peakState, prevT, alpha * dt, derivative, scratch);
          const subY = peakState[1];
          const subVy = peakState[3];
          if (!Number.isFinite(subY) || !Number.isFinite(subVy)) {
            break;
          }
          if (Math.abs(subVy) > TRIG_EPSILON) {
            alpha = clamp(alpha - subY / (subVy * dt), 0, 1);
          }
        }
        rk4StepInPlace(state, peakState, prevT, alpha * dt, derivative, scratch);
        if (
          Number.isFinite(peakState[0]) &&
          Number.isFinite(peakState[2]) &&
          Number.isFinite(peakState[3])
        ) {
          impactT = prevT + alpha * dt;
          impactX = peakState[0];
          impactVx = peakState[2];
          impactVy = peakState[3];
        }
      }

      if (pendingPeakSample !== null && pendingPeakSample.t < impactT) {
        pushDecimatedSample(pendingPeakSample, true);
      }

      const impactSample = makeSample(
        impactT,
        impactX,
        0,
        impactVx,
        impactVy,
        gravity,
        dragCoeff,
      );
      if (isDefaultDragRun && samples.length >= MAX_DEFAULT_DRAG_SAMPLES) {
        peakSampleIndex = compactSamples(samples, peakSampleIndex);
      }
      samples.push(impactSample);
      truncated = false;

      return {
        samples,
        metrics: {
          range: impactSample.x,
          maxHeight: normalizeZero(maxHeight),
          timeToPeak: normalizeZero(timeToPeak),
          flightTime: impactSample.t,
          impactSpeed: impactSample.speed,
          impactAngleDeg: computeImpactAngleDeg(impactSample.vx, impactSample.vy),
        },
        truncated,
      };
    }

    if (isDefaultDragRun) {
      if (pendingPeakSample !== null) {
        pushDecimatedSample(pendingPeakSample, true);
      }
      stepsSinceEmit++;
      if (forceEmitNextAsPeak || stepsSinceEmit >= sampleStride) {
        pushDecimatedSample(
          makeSample(nextT, nextX, nextY, nextVx, nextVy, gravity, dragCoeff),
          forceEmitNextAsPeak,
        );
      }
    } else {
      samples.push(makeSample(nextT, nextX, nextY, nextVx, nextVy, gravity, dragCoeff));
    }
    const tmp = state;
    state = nextState;
    nextState = tmp;
    t = nextT;
  }

  if (isDefaultDragRun && t > lastEmittedT) {
    if (samples.length >= MAX_DEFAULT_DRAG_SAMPLES) {
      peakSampleIndex = compactSamples(samples, peakSampleIndex);
    }
    samples.push(makeSample(t, state[0], state[1], state[2], state[3], gravity, dragCoeff));
  }

  const last = samples[samples.length - 1];
  return {
    samples,
    metrics: {
      range: last.x,
      maxHeight: normalizeZero(maxHeight),
      timeToPeak: normalizeZero(timeToPeak),
      flightTime: last.t,
      impactSpeed: last.speed,
      impactAngleDeg: computeImpactAngleDeg(last.vx, last.vy),
    },
    truncated,
  };
}

export const PROJECTILE_PARAMETER_DEFS: readonly ParameterDefinition[] = [
  {
    id: 'v0',
    label: 'Velocità iniziale',
    symbolLatex: 'v_0',
    unit: 'm/s',
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 25,
  },
  {
    id: 'angleDeg',
    label: 'Angolo di lancio',
    symbolLatex: '\\theta',
    unit: '°',
    min: 0,
    max: 90,
    step: 1,
    defaultValue: 45,
  },
  {
    id: 'y0',
    label: 'Altezza iniziale',
    symbolLatex: 'y_0',
    unit: 'm',
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 0,
  },
  {
    id: 'gravity',
    label: 'Accelerazione di gravità',
    symbolLatex: 'g',
    unit: 'm/s²',
    min: 0.5,
    max: 25,
    step: 0.01,
    defaultValue: 9.81,
  },
  {
    id: 'dragCoeff',
    label: 'Attrito aerodinamico',
    symbolLatex: 'k = \\frac{c}{m}',
    unit: 'm⁻¹',
    min: 0,
    max: 0.1,
    step: 0.001,
    defaultValue: 0,
  },
];

export const PROJECTILE_PRESETS: readonly SimulationPreset<ProjectileParams>[] = [
  {
    id: 'max-range-45',
    label: 'Lancio a 45° — Gittata massima',
    description: 'Condizione classica senza attrito dal livello del suolo.',
    params: {
      v0: 25,
      angleDeg: 45,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0,
    },
  },
  {
    id: 'cliff-launch',
    label: 'Lancio da una scogliera (y₀ = 25 m)',
    description: 'Traiettoria con quota iniziale positiva rispetto al suolo.',
    params: {
      v0: 20,
      angleDeg: 30,
      y0: 25,
      gravity: 9.81,
      dragCoeff: 0,
    },
  },
  {
    id: 'air-drag-comparison',
    label: "Confronto con attrito dell'aria",
    description: 'Resistenza quadratica attiva per evidenziare la traiettoria asimmetrica.',
    params: {
      v0: 35,
      angleDeg: 45,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0.02,
    },
  },
  {
    id: 'moon-gravity',
    label: 'Sulla Luna (g = 1.62 m/s²)',
    description: 'Stesso lancio in condizioni di bassa gravità lunare.',
    params: {
      v0: 15,
      angleDeg: 45,
      y0: 0,
      gravity: 1.62,
      dragCoeff: 0,
    },
  },
];
