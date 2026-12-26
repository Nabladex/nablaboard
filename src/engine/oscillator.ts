/**
 * Pure physics engine for the Damped Harmonic Oscillator (massa-molla-smorzatore).
 *
 * Equation of motion:
 *   m * x'' + c * x' + k * x = 0   =>   a = -(k / m) * x - (c / m) * v
 *
 * RULE: Pure, deterministic TypeScript only. Zero UI/DOM dependencies.
 */

import { createRk4Scratch, rk4StepInPlace } from './integrators';
import type { ParameterDefinition, SimulationPreset } from './types';

export type DampingRegime =
  | 'undamped'
  | 'underdamped'
  | 'critically-damped'
  | 'overdamped';

export interface OscillatorParams {
  /** Mass m (kg), > 0. */
  mass: number;
  /** Spring stiffness k (N/m), > 0. */
  stiffness: number;
  /** Viscous damping coefficient c (N·s/m), >= 0. */
  damping: number;
  /** Initial displacement x0 (m). */
  x0: number;
  /** Initial velocity v0 (m/s). */
  v0: number;
  /** Simulated time window T (s), > 0. */
  duration: number;
}

export interface OscillatorSample {
  t: number;
  x: number;
  v: number;
  a: number;
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
  dissipatedEnergy: number;
}

export interface OscillatorMetrics {
  /** Natural angular frequency ω₀ = sqrt(k / m) (rad/s). */
  naturalOmega: number;
  /** Natural period T₀ = 2π / ω₀ (s). */
  naturalPeriod: number;
  /** Damping ratio ζ = c / (2 * sqrt(m * k)). */
  dampingRatio: number;
  /** Damped angular frequency ω_d = ω₀ * sqrt(1 - ζ²) for ζ < 1, else null. */
  dampedOmega: number | null;
  /** Damped period T_d = 2π / ω_d for ω_d > 0, else null. */
  dampedPeriod: number | null;
  /** Classified damping regime with numerical tolerance around 0 and 1. */
  regime: DampingRegime;
  /** Initial mechanical energy E₀ (J). */
  initialEnergy: number;
  /** Final mechanical energy E_end (J). */
  finalEnergy: number;
  /** Peak absolute displacement max |x(t)| (m). */
  maxDisplacement: number;
  /** Peak speed max |v(t)| (m/s). */
  maxSpeed: number;
}

export interface OscillatorSimulationOptions {
  /** Fixed integration time step in seconds. When omitted, chosen adaptively. */
  dt?: number;
  /** Safety cap on integration steps. */
  maxSteps?: number;
}

export interface OscillatorSimulationResult {
  params: OscillatorParams;
  samples: OscillatorSample[];
  metrics: OscillatorMetrics;
  dt: number;
}

export interface AnalyticalOscillatorState {
  t: number;
  x: number;
  v: number;
  a: number;
}

const DEFAULT_MAX_STEPS = 20_000;
const UNDAMPED_EPSILON = 1e-9;
const CRITICAL_EPSILON = 1e-3;
const MIN_POSITIVE = 1e-6;
const TIME_EPSILON = 1e-12;

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeParams(params: OscillatorParams): OscillatorParams {
  return {
    mass: Math.max(
      MIN_POSITIVE,
      Number.isFinite(params.mass) ? params.mass : 1,
    ),
    stiffness: Math.max(
      MIN_POSITIVE,
      Number.isFinite(params.stiffness) ? params.stiffness : 1,
    ),
    damping: Math.max(
      0,
      Number.isFinite(params.damping) ? params.damping : 0,
    ),
    x0: Number.isFinite(params.x0) ? normalizeZero(params.x0) : 0,
    v0: Number.isFinite(params.v0) ? normalizeZero(params.v0) : 0,
    duration: Math.max(
      MIN_POSITIVE,
      Number.isFinite(params.duration) ? params.duration : 10,
    ),
  };
}

function classifyRegime(dampingRatio: number): DampingRegime {
  if (dampingRatio <= UNDAMPED_EPSILON) {
    return 'undamped';
  }
  if (Math.abs(dampingRatio - 1) < CRITICAL_EPSILON) {
    return 'critically-damped';
  }
  if (dampingRatio < 1) {
    return 'underdamped';
  }
  return 'overdamped';
}

function computeAcceleration(
  x: number,
  v: number,
  mass: number,
  stiffness: number,
  damping: number,
): number {
  return normalizeZero(-(stiffness / mass) * x - (damping / mass) * v);
}

function makeSample(
  t: number,
  x: number,
  v: number,
  mass: number,
  stiffness: number,
  damping: number,
  initialEnergy: number,
): OscillatorSample {
  const safeT = normalizeZero(t);
  const safeX = normalizeZero(x);
  const safeV = normalizeZero(v);
  const a = computeAcceleration(safeX, safeV, mass, stiffness, damping);
  const kineticEnergy = normalizeZero(0.5 * mass * safeV * safeV);
  const potentialEnergy = normalizeZero(0.5 * stiffness * safeX * safeX);
  const totalEnergy = normalizeZero(kineticEnergy + potentialEnergy);
  const dissipatedEnergy = normalizeZero(Math.max(0, initialEnergy - totalEnergy));

  return {
    t: safeT,
    x: safeX,
    v: safeV,
    a,
    kineticEnergy,
    potentialEnergy,
    totalEnergy,
    dissipatedEnergy,
  };
}

/**
 * Computes analytical oscillator metrics (ω₀, T₀, ζ, ω_d, T_d, regime, E₀).
 * Peak/final values default to initial state until populated by simulation.
 */
export function computeOscillatorMetrics(
  params: OscillatorParams,
): OscillatorMetrics {
  const { mass, stiffness, damping, x0, v0 } = sanitizeParams(params);
  const naturalOmega = Math.sqrt(stiffness / mass);
  const naturalPeriod = (2 * Math.PI) / naturalOmega;
  const dampingRatio = damping / (2 * Math.sqrt(mass * stiffness));
  const regime = classifyRegime(dampingRatio);

  const dampedOmega =
    dampingRatio < 1
      ? naturalOmega * Math.sqrt(Math.max(0, 1 - dampingRatio * dampingRatio))
      : null;
  const dampedPeriod =
    dampedOmega !== null && dampedOmega > 0
      ? (2 * Math.PI) / dampedOmega
      : null;

  const initialEnergy = normalizeZero(
    0.5 * mass * v0 * v0 + 0.5 * stiffness * x0 * x0,
  );

  return {
    naturalOmega: normalizeZero(naturalOmega),
    naturalPeriod: normalizeZero(naturalPeriod),
    dampingRatio: normalizeZero(dampingRatio),
    dampedOmega: dampedOmega !== null ? normalizeZero(dampedOmega) : null,
    dampedPeriod: dampedPeriod !== null ? normalizeZero(dampedPeriod) : null,
    regime,
    initialEnergy,
    finalEnergy: initialEnergy,
    maxDisplacement: normalizeZero(Math.abs(x0)),
    maxSpeed: normalizeZero(Math.abs(v0)),
  };
}

/**
 * Evaluates the exact analytical solution for undamped and underdamped
 * regimes (0 <= ζ < 1) at time `t`.
 */
export function evaluateAnalyticalUnderdamped(
  params: OscillatorParams,
  t: number,
): AnalyticalOscillatorState {
  const safeParams = sanitizeParams(params);
  const { mass, stiffness, damping, x0, v0 } = safeParams;
  const metrics = computeOscillatorMetrics(safeParams);

  if (metrics.dampedOmega === null || metrics.dampedOmega <= 0) {
    throw new RangeError(
      `evaluateAnalyticalUnderdamped requires 0 <= dampingRatio < 1 (got ${metrics.dampingRatio})`,
    );
  }

  const safeT = Number.isFinite(t) ? t : 0;
  const gamma = damping / (2 * mass);
  const omegaD = metrics.dampedOmega;
  const decay = Math.exp(-gamma * safeT);
  const cosTerm = Math.cos(omegaD * safeT);
  const sinTerm = Math.sin(omegaD * safeT);

  const coeffA = x0;
  const coeffB = (v0 + gamma * x0) / omegaD;

  const x = normalizeZero(decay * (coeffA * cosTerm + coeffB * sinTerm));
  const v = normalizeZero(
    decay *
      ((coeffB * omegaD - gamma * coeffA) * cosTerm -
        (coeffA * omegaD + gamma * coeffB) * sinTerm),
  );
  const a = computeAcceleration(x, v, mass, stiffness, damping);

  return {
    t: normalizeZero(safeT),
    x,
    v,
    a,
  };
}

/**
 * Numerically simulates a damped harmonic oscillator over [0, duration]
 * using classical 4th-order Runge-Kutta integration (`rk4Step`).
 */
export function simulateOscillator(
  params: OscillatorParams,
  options?: OscillatorSimulationOptions,
): OscillatorSimulationResult {
  const safeParams = sanitizeParams(params);
  const { mass, stiffness, damping, x0, v0, duration } = safeParams;
  const baseMetrics = computeOscillatorMetrics(safeParams);
  const { initialEnergy } = baseMetrics;

  const maxSteps =
    options?.maxSteps !== undefined &&
    Number.isFinite(options.maxSteps) &&
    options.maxSteps > 0
      ? Math.floor(options.maxSteps)
      : DEFAULT_MAX_STEPS;

  const rawDt =
    options?.dt !== undefined && Number.isFinite(options.dt) && options.dt > 0
      ? options.dt
      : clamp(
          Math.min(baseMetrics.naturalPeriod / 120, duration / 400),
          1e-4,
          0.02,
        );

  const dt = duration / rawDt > maxSteps ? duration / maxSteps : rawDt;

  const stiffnessOverMass = stiffness / mass;
  const dampingOverMass = damping / mass;

  const derivative = (
    s: ArrayLike<number>,
    _t: number,
    out: Float64Array,
  ): void => {
    const x = s[0];
    const v = s[1];
    out[0] = v;
    out[1] = -stiffnessOverMass * x - dampingOverMass * v;
  };

  const initialSample = makeSample(
    0,
    x0,
    v0,
    mass,
    stiffness,
    damping,
    initialEnergy,
  );
  const samples: OscillatorSample[] = [initialSample];

  const scratch = createRk4Scratch(2);
  let state = new Float64Array(2);
  state[0] = x0;
  state[1] = v0;
  let nextState = new Float64Array(2);
  let t = 0;
  let maxDisplacement = Math.abs(initialSample.x);
  let maxSpeed = Math.abs(initialSample.v);

  for (let step = 0; step < maxSteps; step++) {
    const remaining = duration - t;
    if (remaining <= TIME_EPSILON) {
      break;
    }

    const stepDt = remaining < dt ? remaining : dt;
    rk4StepInPlace(state, nextState, t, stepDt, derivative, scratch);
    const nextT = remaining < dt ? duration : t + stepDt;

    if (!Number.isFinite(nextState[0]) || !Number.isFinite(nextState[1])) {
      break;
    }

    const sample = makeSample(
      nextT,
      nextState[0],
      nextState[1],
      mass,
      stiffness,
      damping,
      initialEnergy,
    );
    samples.push(sample);

    maxDisplacement = Math.max(maxDisplacement, Math.abs(sample.x));
    maxSpeed = Math.max(maxSpeed, Math.abs(sample.v));

    const tmp = state;
    state = nextState;
    nextState = tmp;
    t = nextT;
  }

  const lastSample = samples[samples.length - 1];
  const metrics: OscillatorMetrics = {
    ...baseMetrics,
    finalEnergy: lastSample.totalEnergy,
    maxDisplacement: normalizeZero(maxDisplacement),
    maxSpeed: normalizeZero(maxSpeed),
  };

  return {
    params: safeParams,
    samples,
    metrics,
    dt,
  };
}

export const OSCILLATOR_PARAMETER_DEFS: readonly ParameterDefinition[] = [
  {
    id: 'mass',
    label: 'Massa',
    symbolLatex: 'm',
    unit: 'kg',
    min: 0.1,
    max: 10,
    step: 0.1,
    defaultValue: 1,
  },
  {
    id: 'stiffness',
    label: 'Costante elastica',
    symbolLatex: 'k',
    unit: 'N/m',
    min: 1,
    max: 100,
    step: 0.5,
    defaultValue: 16,
  },
  {
    id: 'damping',
    label: 'Coefficiente di smorzamento',
    symbolLatex: 'c',
    unit: 'N·s/m',
    min: 0,
    max: 25,
    step: 0.1,
    defaultValue: 1.2,
  },
  {
    id: 'x0',
    label: 'Spostamento iniziale',
    symbolLatex: 'x_0',
    unit: 'm',
    min: -5,
    max: 5,
    step: 0.1,
    defaultValue: 2,
  },
  {
    id: 'v0',
    label: 'Velocità iniziale',
    symbolLatex: 'v_0',
    unit: 'm/s',
    min: -10,
    max: 10,
    step: 0.1,
    defaultValue: 0,
  },
  {
    id: 'duration',
    label: 'Finestra temporale',
    symbolLatex: 'T',
    unit: 's',
    min: 1,
    max: 30,
    step: 0.5,
    defaultValue: 10,
  },
];

export const OSCILLATOR_PRESETS: readonly SimulationPreset<OscillatorParams>[] = [
  {
    id: 'simple-harmonic',
    label: 'Moto armonico semplice (senza attrito)',
    description: 'Oscillatore ideale con c = 0 ed energia meccanica conservata.',
    params: {
      mass: 1,
      stiffness: 16,
      damping: 0,
      x0: 2,
      v0: 0,
      duration: 10,
    },
  },
  {
    id: 'underdamped',
    label: 'Smorzamento sottocritico (oscillazioni smorzate)',
    description: 'Regime 0 < ζ < 1 con ampiezza decrescente esponenzialmente.',
    params: {
      mass: 1,
      stiffness: 16,
      damping: 1.2,
      x0: 2,
      v0: 0,
      duration: 10,
    },
  },
  {
    id: 'critically-damped',
    label: 'Smorzamento critico (ammortizzatore ideale)',
    description: 'Ritorno più rapido all’equilibrio senza oscillazioni (c = 2√mk).',
    params: {
      mass: 1,
      stiffness: 16,
      damping: 8,
      x0: 2,
      v0: 0,
      duration: 10,
    },
  },
  {
    id: 'overdamped',
    label: 'Smorzamento sovracritico (fluido viscoso)',
    description: 'Regime ζ > 1 con ritorno lento e monotono verso la posizione di equilibrio.',
    params: {
      mass: 1,
      stiffness: 16,
      damping: 16,
      x0: 2,
      v0: 0,
      duration: 10,
    },
  },
];
