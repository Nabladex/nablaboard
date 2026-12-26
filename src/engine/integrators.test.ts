import { describe, expect, it } from 'vitest';
import { rk4Step } from './integrators';

describe('rk4Step', () => {
  it('matches exponential decay analytical solution with high accuracy', () => {
    const lambda = 0.7;
    const y0 = 10;
    const dt = 0.05;
    const steps = 40; // total time = 2.0 s

    const derivative = (state: readonly number[]): number[] => [-lambda * state[0]];

    let state = [y0];
    let t = 0;
    for (let i = 0; i < steps; i++) {
      state = rk4Step(state, t, dt, derivative);
      t += dt;
    }

    const exact = y0 * Math.exp(-lambda * t);
    expect(state[0]).toBeCloseTo(exact, 6);
  });

  it('does not mutate the input state vector', () => {
    const initial = [1, 2, 3];
    const snapshot = [...initial];
    const next = rk4Step(initial, 0, 0.1, (s) => [s[0], -s[1], 0.5]);

    expect(initial).toEqual(snapshot);
    expect(next).not.toBe(initial);
  });

  it('conserves energy accurately for a simple harmonic oscillator', () => {
    const omega = 2;
    const dt = 0.01;
    const steps = 200; // 2.0 s

    // state = [x, v], x' = v, v' = -omega^2 * x
    const derivative = (s: readonly number[]): number[] => [
      s[1],
      -(omega * omega) * s[0],
    ];

    let state = [1, 0];
    const initialEnergy = 0.5 * (state[1] * state[1] + omega * omega * state[0] * state[0]);

    for (let i = 0; i < steps; i++) {
      state = rk4Step(state, i * dt, dt, derivative);
    }

    const finalEnergy = 0.5 * (state[1] * state[1] + omega * omega * state[0] * state[0]);
    expect(finalEnergy).toBeCloseTo(initialEnergy, 6);
  });
});
