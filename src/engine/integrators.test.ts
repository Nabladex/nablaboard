import { describe, expect, it } from 'vitest';
import { createRk4Scratch, rk4Step, rk4StepInPlace } from './integrators';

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

describe('rk4StepInPlace', () => {
  it('matches rk4Step on exponential decay', () => {
    const lambda = 0.7;
    const y0 = 10;
    const dt = 0.05;
    const steps = 40;

    const allocDerivative = (s: readonly number[]): number[] => [-lambda * s[0]];
    const inPlaceDerivative = (s: ArrayLike<number>, _t: number, out: Float64Array): void => {
      out[0] = -lambda * s[0];
    };

    let refState = [y0];
    const scratch = createRk4Scratch(1);
    let state = new Float64Array([y0]);
    let nextState = new Float64Array(1);
    let t = 0;

    for (let i = 0; i < steps; i++) {
      refState = rk4Step(refState, t, dt, allocDerivative);
      rk4StepInPlace(state, nextState, t, dt, inPlaceDerivative, scratch);
      const tmp = state;
      state = nextState;
      nextState = tmp;
      t += dt;
    }

    expect(state[0]).toBeCloseTo(refState[0], 14);
    expect(state[0]).toBeCloseTo(y0 * Math.exp(-lambda * t), 6);
  });

  it('matches rk4Step on simple harmonic oscillation', () => {
    const omega = 2;
    const dt = 0.01;
    const steps = 200;

    const allocDerivative = (s: readonly number[]): number[] => [
      s[1],
      -(omega * omega) * s[0],
    ];
    const inPlaceDerivative = (s: ArrayLike<number>, _t: number, out: Float64Array): void => {
      out[0] = s[1];
      out[1] = -(omega * omega) * s[0];
    };

    let refState = [1, 0];
    const scratch = createRk4Scratch(2);
    let state = new Float64Array([1, 0]);
    let nextState = new Float64Array(2);

    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      refState = rk4Step(refState, t, dt, allocDerivative);
      rk4StepInPlace(state, nextState, t, dt, inPlaceDerivative, scratch);
      const tmp = state;
      state = nextState;
      nextState = tmp;
    }

    expect(state[0]).toBeCloseTo(refState[0], 14);
    expect(state[1]).toBeCloseTo(refState[1], 14);
  });

  it('produces identical results when out aliases state (out === state)', () => {
    const omega = 2.5;
    const dt = 0.02;
    const steps = 100;

    const inPlaceDerivative = (s: ArrayLike<number>, _t: number, out: Float64Array): void => {
      out[0] = s[1];
      out[1] = -(omega * omega) * s[0] - 0.3 * s[1];
    };

    const scratchDistinct = createRk4Scratch(2);
    let distinctState = new Float64Array([2, -1]);
    let distinctNext = new Float64Array(2);

    const scratchAliased = createRk4Scratch(2);
    const aliasedState = new Float64Array([2, -1]);

    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      rk4StepInPlace(distinctState, distinctNext, t, dt, inPlaceDerivative, scratchDistinct);
      const tmp = distinctState;
      distinctState = distinctNext;
      distinctNext = tmp;

      rk4StepInPlace(aliasedState, aliasedState, t, dt, inPlaceDerivative, scratchAliased);
    }

    expect(aliasedState[0]).toBe(distinctState[0]);
    expect(aliasedState[1]).toBe(distinctState[1]);
  });
});
