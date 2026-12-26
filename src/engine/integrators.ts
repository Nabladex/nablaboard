/**
 * Generic numerical ODE integrators for NablaBoard physics simulations.
 *
 * RULE: Pure, deterministic TypeScript only. Zero UI/DOM dependencies.
 */

export type DerivativeFn = (state: readonly number[], t: number) => number[];

export type InPlaceDerivativeFn = (
  state: ArrayLike<number>,
  t: number,
  out: Float64Array,
) => void;

export interface Rk4Scratch {
  readonly size: number;
  readonly k1: Float64Array;
  readonly k2: Float64Array;
  readonly k3: Float64Array;
  readonly k4: Float64Array;
  readonly stage: Float64Array;
}

/**
 * Allocates reusable typed-array scratch buffers for `rk4StepInPlace`.
 */
export function createRk4Scratch(size: number): Rk4Scratch {
  const n = Math.max(0, Math.floor(size));
  return {
    size: n,
    k1: new Float64Array(n),
    k2: new Float64Array(n),
    k3: new Float64Array(n),
    k4: new Float64Array(n),
    stage: new Float64Array(n),
  };
}

/**
 * Advances an ODE state vector by one step `dt` using the classical
 * 4th-order Runge-Kutta (RK4) method, writing the result into `out`
 * using pre-allocated `scratch` buffers with zero heap allocations.
 *
 * Safe when `out === state` because `state` is read completely before
 * `out` is written.
 */
export function rk4StepInPlace(
  state: ArrayLike<number>,
  out: Float64Array | number[],
  t: number,
  dt: number,
  derivative: InPlaceDerivativeFn,
  scratch: Rk4Scratch,
): void {
  const n = Math.min(state.length, out.length, scratch.size);
  const { k1, k2, k3, k4, stage } = scratch;
  const halfDt = 0.5 * dt;

  derivative(state, t, k1);

  for (let i = 0; i < n; i++) {
    stage[i] = state[i] + halfDt * k1[i];
  }
  derivative(stage, t + halfDt, k2);

  for (let i = 0; i < n; i++) {
    stage[i] = state[i] + halfDt * k2[i];
  }
  derivative(stage, t + halfDt, k3);

  for (let i = 0; i < n; i++) {
    stage[i] = state[i] + dt * k3[i];
  }
  derivative(stage, t + dt, k4);

  const dtOver6 = dt / 6;
  for (let i = 0; i < n; i++) {
    out[i] = state[i] + dtOver6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
}

/**
 * Advances an ODE state vector by one step `dt` using the classical
 * 4th-order Runge-Kutta (RK4) method.
 *
 * Does not mutate the input `state` array.
 */
export function rk4Step(
  state: readonly number[],
  t: number,
  dt: number,
  derivative: DerivativeFn,
): number[] {
  const n = state.length;
  const k1 = derivative(state, t);

  const s2 = new Array<number>(n);
  const halfDt = 0.5 * dt;
  for (let i = 0; i < n; i++) {
    s2[i] = state[i] + halfDt * k1[i];
  }
  const k2 = derivative(s2, t + halfDt);

  const s3 = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    s3[i] = state[i] + halfDt * k2[i];
  }
  const k3 = derivative(s3, t + halfDt);

  const s4 = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    s4[i] = state[i] + dt * k3[i];
  }
  const k4 = derivative(s4, t + dt);

  const next = new Array<number>(n);
  const dtOver6 = dt / 6;
  for (let i = 0; i < n; i++) {
    next[i] = state[i] + dtOver6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }

  return next;
}
