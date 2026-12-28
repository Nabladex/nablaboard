import { describe, expect, it } from 'vitest';
import {
  OSCILLATOR_PARAMETER_DEFS,
  OSCILLATOR_PRESETS,
  computeOscillatorMetrics,
  evaluateAnalyticalUnderdamped,
  simulateOscillator,
  type OscillatorParams,
} from './index';

describe('damped harmonic oscillator physics engine', () => {
  it('conserves total energy and matches analytical solution when undamped (c = 0)', () => {
    const params: OscillatorParams = {
      mass: 1,
      stiffness: 16,
      damping: 0,
      x0: 2,
      v0: 0,
      duration: 10,
    };

    const result = simulateOscillator(params);
    const { metrics, samples } = result;

    expect(metrics.regime).toBe('undamped');
    expect(metrics.dampingRatio).toBe(0);
    expect(metrics.naturalOmega).toBeCloseTo(4, 10);
    expect(metrics.naturalPeriod).toBeCloseTo((2 * Math.PI) / 4, 10);
    expect(metrics.dampedOmega).toBeCloseTo(metrics.naturalOmega, 10);
    expect(metrics.dampedPeriod).toBeCloseTo(metrics.naturalPeriod, 10);
    expect(samples[samples.length - 1].t).toBeCloseTo(params.duration, 10);

    const e0 = metrics.initialEnergy;
    expect(e0).toBeCloseTo(0.5 * params.stiffness * params.x0 * params.x0, 10);

    for (const sample of samples) {
      const relEnergyError = Math.abs(sample.totalEnergy - e0) / e0;
      expect(relEnergyError).toBeLessThan(1e-4);

      const exact = evaluateAnalyticalUnderdamped(params, sample.t);
      expect(Math.abs(sample.x - exact.x)).toBeLessThan(1e-4);
      expect(Math.abs(sample.v - exact.v)).toBeLessThan(1e-3);
    }

    expect(Math.abs(metrics.finalEnergy - e0) / e0).toBeLessThan(1e-4);
    expect(metrics.maxDisplacement).toBeCloseTo(2, 3);
    expect(metrics.maxSpeed).toBeCloseTo(8, 2);
  });

  it('matches analytical underdamped solution with monotonic energy decay and balanced energies', () => {
    const params: OscillatorParams = {
      mass: 1,
      stiffness: 16,
      damping: 1.2,
      x0: 2,
      v0: 0,
      duration: 10,
    };

    const result = simulateOscillator(params);
    const { metrics, samples } = result;

    expect(metrics.regime).toBe('underdamped');
    expect(metrics.dampingRatio).toBeGreaterThan(0);
    expect(metrics.dampingRatio).toBeLessThan(1);
    expect(metrics.dampedOmega).not.toBeNull();
    expect(metrics.dampedPeriod).not.toBeNull();

    const e0 = metrics.initialEnergy;
    let prevEnergy = samples[0].totalEnergy;

    for (const sample of samples) {
      const exact = evaluateAnalyticalUnderdamped(params, sample.t);
      expect(Math.abs(sample.x - exact.x)).toBeLessThan(1e-4);
      expect(Math.abs(sample.v - exact.v)).toBeLessThan(1e-3);

      // Mechanical energy is non-increasing (allow tiny floating-point slack).
      expect(sample.totalEnergy).toBeLessThanOrEqual(prevEnergy + 1e-10);
      prevEnergy = sample.totalEnergy;

      // Energy balance: Ek + Ep + Ediss = E0.
      const balance =
        sample.kineticEnergy + sample.potentialEnergy + sample.dissipatedEnergy;
      expect(balance).toBeCloseTo(e0, 8);
    }

    expect(metrics.finalEnergy).toBeLessThan(e0);
  });

  it('classifies critically damped regime (ζ ≈ 1) and returns without overshoot', () => {
    const params: OscillatorParams = {
      mass: 1,
      stiffness: 16,
      damping: 2 * Math.sqrt(1 * 16), // 8
      x0: 2,
      v0: 0,
      duration: 5,
    };

    const result = simulateOscillator(params);
    const { metrics, samples } = result;

    expect(metrics.regime).toBe('critically-damped');
    expect(metrics.dampingRatio).toBeCloseTo(1, 10);
    expect(metrics.dampedOmega).toBeNull();
    expect(metrics.dampedPeriod).toBeNull();

    for (const sample of samples) {
      expect(sample.x).toBeGreaterThanOrEqual(0);
    }

    expect(samples[samples.length - 1].x).toBeLessThan(0.01);
    expect(() => evaluateAnalyticalUnderdamped(params, 1)).toThrow(RangeError);
  });

  it('classifies overdamped regime (ζ > 1) and decays slower than critical damping', () => {
    const criticalParams: OscillatorParams = {
      mass: 1,
      stiffness: 16,
      damping: 8,
      x0: 2,
      v0: 0,
      duration: 4,
    };
    const overdampedParams: OscillatorParams = {
      ...criticalParams,
      damping: 16,
    };

    const critical = simulateOscillator(criticalParams, { dt: 0.005 });
    const overdamped = simulateOscillator(overdampedParams, { dt: 0.005 });

    expect(overdamped.metrics.regime).toBe('overdamped');
    expect(overdamped.metrics.dampingRatio).toBeCloseTo(2, 10);
    expect(overdamped.metrics.dampedOmega).toBeNull();
    expect(overdamped.metrics.dampedPeriod).toBeNull();

    // At the same elapsed time, overdamped displacement remains larger than critical.
    const idx = Math.floor(critical.samples.length / 4); // t ≈ 1 s
    expect(overdamped.samples[idx].x).toBeGreaterThan(critical.samples[idx].x);
    expect(
      overdamped.samples[overdamped.samples.length - 1].x,
    ).toBeGreaterThan(critical.samples[critical.samples.length - 1].x);

    for (const sample of overdamped.samples) {
      expect(sample.x).toBeGreaterThanOrEqual(0);
    }
  });

  it('remains at rest at static equilibrium (x0 = 0, v0 = 0) with no NaN', () => {
    const params: OscillatorParams = {
      mass: 2,
      stiffness: 10,
      damping: 1.5,
      x0: 0,
      v0: 0,
      duration: 5,
    };

    const result = simulateOscillator(params);

    expect(result.metrics.initialEnergy).toBe(0);
    expect(result.metrics.finalEnergy).toBe(0);
    expect(result.metrics.maxDisplacement).toBe(0);
    expect(result.metrics.maxSpeed).toBe(0);

    for (const sample of result.samples) {
      expect(sample.x).toBe(0);
      expect(sample.v).toBe(0);
      expect(sample.a).toBe(0);
      expect(sample.kineticEnergy).toBe(0);
      expect(sample.potentialEnergy).toBe(0);
      expect(sample.totalEnergy).toBe(0);
      expect(sample.dissipatedEnergy).toBe(0);
      expect(Number.isNaN(sample.x)).toBe(false);
    }
  });

  it('exposes complete parameter definitions and valid presets for all four regimes', () => {
    expect(OSCILLATOR_PARAMETER_DEFS.map((d) => d.id)).toEqual([
      'mass',
      'stiffness',
      'damping',
      'x0',
      'v0',
      'duration',
    ]);
    expect(OSCILLATOR_PRESETS).toHaveLength(4);

    const regimes = OSCILLATOR_PRESETS.map(
      (preset) => computeOscillatorMetrics(preset.params).regime,
    );
    expect(regimes).toEqual([
      'undamped',
      'underdamped',
      'critically-damped',
      'overdamped',
    ]);
  });

  it('preserves energy balance and monotonic dissipation across all four regimes', () => {
    for (const preset of OSCILLATOR_PRESETS) {
      const result = simulateOscillator(preset.params);
      const e0 = result.metrics.initialEnergy;
      let prevEnergy = result.samples[0].totalEnergy;

      for (const sample of result.samples) {
        if (result.metrics.regime === 'undamped') {
          expect(Math.abs(sample.totalEnergy - e0) / e0).toBeLessThan(1e-4);
        } else {
          expect(sample.totalEnergy).toBeLessThanOrEqual(prevEnergy + 1e-10);
          const balance =
            sample.kineticEnergy + sample.potentialEnergy + sample.dissipatedEnergy;
          expect(balance).toBeCloseTo(e0, 8);
        }
        prevEnergy = sample.totalEnergy;
      }

      if (result.metrics.regime !== 'undamped') {
        expect(result.metrics.finalEnergy).toBeLessThan(e0);
      }
    }
  });

  it('matches high-resolution RK4 (dt <= 1e-4) within 1e-8 across all four regimes and near-critical transitions', () => {
    const m = 1;
    const k = 16;
    const cCritical = 2 * Math.sqrt(m * k); // 8

    const cases: Array<{ label: string; params: OscillatorParams }> = [
      {
        label: 'undamped (zeta = 0)',
        params: { mass: m, stiffness: k, damping: 0, x0: 2, v0: -1.5, duration: 4 },
      },
      {
        label: 'underdamped (zeta = 0.15)',
        params: {
          mass: m,
          stiffness: k,
          damping: 0.15 * cCritical,
          x0: 2,
          v0: -1.5,
          duration: 4,
        },
      },
      {
        label: 'near-critical underdamped (zeta = 0.9995)',
        params: {
          mass: m,
          stiffness: k,
          damping: 0.9995 * cCritical,
          x0: 2,
          v0: -1.5,
          duration: 4,
        },
      },
      {
        label: 'critically damped (zeta = 1.0)',
        params: {
          mass: m,
          stiffness: k,
          damping: cCritical,
          x0: 2,
          v0: -1.5,
          duration: 4,
        },
      },
      {
        label: 'near-critical overdamped (zeta = 1.0005)',
        params: {
          mass: m,
          stiffness: k,
          damping: 1.0005 * cCritical,
          x0: 2,
          v0: -1.5,
          duration: 4,
        },
      },
      {
        label: 'overdamped (zeta = 2.0)',
        params: {
          mass: m,
          stiffness: k,
          damping: 2 * cCritical,
          x0: 2,
          v0: -1.5,
          duration: 4,
        },
      },
      {
        label: 'stiff overdamped (m = 0.1, k = 100, c = 25)',
        params: {
          mass: 0.1,
          stiffness: 100,
          damping: 25,
          x0: 2,
          v0: 0,
          duration: 4,
        },
      },
    ];

    for (const { params } of cases) {
      const analytical = simulateOscillator(params);
      const subSteps = Math.max(1, Math.ceil(analytical.dt / 1e-4));
      const rk4Dt = analytical.dt / subSteps;
      const intervals = analytical.samples.length - 1;
      const rk4 = simulateOscillator(params, {
        dt: rk4Dt,
        maxSteps: intervals * subSteps + 10,
      });

      expect(analytical.samples[0].t).toBe(0);
      expect(analytical.samples[intervals].t).toBe(params.duration);

      for (let i = 0; i <= intervals; i++) {
        const aSample = analytical.samples[i];
        const rSample = rk4.samples[i * subSteps];
        expect(Math.abs(aSample.t - rSample.t)).toBeLessThan(1e-10);
        expect(Math.abs(aSample.x - rSample.x)).toBeLessThan(1e-8);
        expect(Math.abs(aSample.v - rSample.v)).toBeLessThan(1e-8);
      }
    }
  });

  it('clamps analytical sample count between 400 and 1,200 intervals and conserves undamped energy within 1e-12', () => {
    const stiffUnderdamped: OscillatorParams = {
      mass: 0.1,
      stiffness: 100,
      damping: 1.2,
      x0: 2,
      v0: 0,
      duration: 30,
    };
    const stiffResult = simulateOscillator(stiffUnderdamped);
    expect(stiffResult.samples.length).toBeGreaterThanOrEqual(401);
    expect(stiffResult.samples.length).toBeLessThanOrEqual(1_201);
    expect(stiffResult.samples[0].t).toBe(0);
    expect(stiffResult.samples[stiffResult.samples.length - 1].t).toBe(
      stiffUnderdamped.duration,
    );

    const stiffUndamped: OscillatorParams = {
      mass: 0.1,
      stiffness: 100,
      damping: 0,
      x0: 2,
      v0: 0,
      duration: 30,
    };
    const undampedResult = simulateOscillator(stiffUndamped);
    expect(undampedResult.samples.length).toBeLessThanOrEqual(1_201);
    const e0 = undampedResult.metrics.initialEnergy;
    for (const sample of undampedResult.samples) {
      const relEnergyDrift = Math.abs(sample.totalEnergy - e0) / e0;
      expect(relEnergyDrift).toBeLessThan(1e-12);
    }

    const stiffOverdamped: OscillatorParams = {
      mass: 0.1,
      stiffness: 100,
      damping: 25,
      x0: 2,
      v0: 0,
      duration: 30,
    };
    const overdampedResult = simulateOscillator(stiffOverdamped);
    expect(overdampedResult.samples.length).toBe(401);
    for (const sample of overdampedResult.samples) {
      expect(Number.isFinite(sample.x)).toBe(true);
      expect(Number.isFinite(sample.v)).toBe(true);
      expect(sample.x).toBeGreaterThanOrEqual(0);
      expect(Object.is(sample.x, -0)).toBe(false);
    }

    // Empty options object still uses the bounded analytical fast path.
    const emptyOptsResult = simulateOscillator(stiffUnderdamped, {});
    expect(emptyOptsResult.samples.length).toBeLessThanOrEqual(1_201);
  });

  it('falls back to RK4 integration when options.dt or options.maxSteps is provided', () => {
    const params: OscillatorParams = {
      mass: 1,
      stiffness: 16,
      damping: 0.4,
      x0: 1.5,
      v0: 0,
      duration: 20,
    };

    const withBoth = simulateOscillator(params, {
      dt: params.duration / 19_999,
      maxSteps: 20_000,
    });
    expect(withBoth.samples.length).toBeGreaterThanOrEqual(20_000);

    const withDtOnly = simulateOscillator(params, { dt: 0.002 });
    expect(withDtOnly.samples.length).toBe(10_001);
    expect(withDtOnly.dt).toBeCloseTo(0.002, 12);

    const withMaxStepsOnly = simulateOscillator(params, { maxSteps: 500 });
    expect(withMaxStepsOnly.samples.length).toBe(501);
    expect(withMaxStepsOnly.dt).toBeCloseTo(params.duration / 500, 12);
  });
});
