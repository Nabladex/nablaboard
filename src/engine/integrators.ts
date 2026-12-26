/**
 * Generic numerical ODE integrators for NablaBoard physics simulations.
 *
 * RULE: Pure, deterministic TypeScript only. Zero UI/DOM dependencies.
 */

export type DerivativeFn = (state: readonly number[], t: number) => number[];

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
