import { describe, expect, it } from 'vitest';
import {
  PROJECTILE_PARAMETER_DEFS,
  PROJECTILE_PRESETS,
  computeIdealProjectileMetrics,
  sampleIdealTrajectory,
  simulateProjectile,
  type ProjectileParams,
} from './index';

describe('projectile physics engine', () => {
  it('matches analytical formulas in the ideal case (dragCoeff = 0, y0 = 0)', () => {
    const params: ProjectileParams = {
      v0: 25,
      angleDeg: 45,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const ideal = computeIdealProjectileMetrics(params);
    const result = simulateProjectile(params);

    expect(result.truncated).toBe(false);
    expect(result.samples[0].x).toBe(0);
    expect(result.samples[0].y).toBe(0);
    expect(result.samples[result.samples.length - 1].y).toBe(0);

    expect(Math.abs(result.metrics.range - ideal.range)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.maxHeight - ideal.maxHeight)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.flightTime - ideal.flightTime)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.timeToPeak - ideal.timeToPeak)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.impactSpeed - ideal.impactSpeed)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.impactAngleDeg - ideal.impactAngleDeg)).toBeLessThan(1e-1);
    expect(result.metrics.impactAngleDeg).toBeCloseTo(-45, 1);
  });

  it('samples ideal trajectory consistently with analytical metrics', () => {
    const params: ProjectileParams = {
      v0: 20,
      angleDeg: 35,
      y0: 10,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const ideal = computeIdealProjectileMetrics(params);
    const samples = sampleIdealTrajectory(params, 50);

    expect(samples).toHaveLength(51);
    expect(samples[0].t).toBe(0);
    expect(samples[0].y).toBeCloseTo(params.y0, 10);

    const last = samples[samples.length - 1];
    expect(last.t).toBeCloseTo(ideal.flightTime, 10);
    expect(last.x).toBeCloseTo(ideal.range, 10);
    expect(last.y).toBe(0);
  });

  it('handles elevated launches (y0 > 0) accurately', () => {
    const params: ProjectileParams = {
      v0: 20,
      angleDeg: 30,
      y0: 25,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const ideal = computeIdealProjectileMetrics(params);
    const result = simulateProjectile(params);

    expect(result.truncated).toBe(false);
    expect(result.samples[result.samples.length - 1].y).toBe(0);
    expect(Math.abs(result.metrics.range - ideal.range)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.maxHeight - ideal.maxHeight)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.flightTime - ideal.flightTime)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.impactSpeed - ideal.impactSpeed)).toBeLessThan(1e-2);
  });

  it('handles horizontal launch from height (angleDeg = 0, y0 > 0)', () => {
    const params: ProjectileParams = {
      v0: 18,
      angleDeg: 0,
      y0: 20,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const expectedTime = Math.sqrt((2 * params.y0) / params.gravity);
    const expectedRange = params.v0 * expectedTime;

    const ideal = computeIdealProjectileMetrics(params);
    const result = simulateProjectile(params);

    expect(ideal.flightTime).toBeCloseTo(expectedTime, 8);
    expect(ideal.range).toBeCloseTo(expectedRange, 8);
    expect(ideal.timeToPeak).toBe(0);
    expect(ideal.maxHeight).toBe(params.y0);

    expect(result.truncated).toBe(false);
    expect(result.samples[result.samples.length - 1].y).toBe(0);
    expect(Math.abs(result.metrics.flightTime - expectedTime)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.range - expectedRange)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.maxHeight - params.y0)).toBeLessThan(1e-6);
  });

  it('reduces range, maxHeight, and specific mechanical energy when dragCoeff > 0', () => {
    const idealParams: ProjectileParams = {
      v0: 35,
      angleDeg: 45,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0,
    };
    const dragParams: ProjectileParams = {
      ...idealParams,
      dragCoeff: 0.02,
    };

    const idealResult = simulateProjectile(idealParams);
    const dragResult = simulateProjectile(dragParams);

    expect(dragResult.truncated).toBe(false);
    expect(dragResult.metrics.range).toBeLessThan(idealResult.metrics.range);
    expect(dragResult.metrics.maxHeight).toBeLessThan(idealResult.metrics.maxHeight);

    // Specific mechanical energy: E = 0.5 * v^2 + g * y must decrease along motion.
    const energies = dragResult.samples.map(
      (s) => 0.5 * s.speed * s.speed + dragParams.gravity * s.y,
    );
    expect(energies[energies.length - 1]).toBeLessThan(energies[0]);

    for (let i = 1; i < energies.length; i++) {
      expect(energies[i]).toBeLessThanOrEqual(energies[i - 1] + 1e-9);
    }
  });

  it('handles vertical launch (angleDeg = 90) without NaN', () => {
    const params: ProjectileParams = {
      v0: 20,
      angleDeg: 90,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const ideal = computeIdealProjectileMetrics(params);
    const result = simulateProjectile(params);

    expect(result.truncated).toBe(false);
    expect(result.metrics.range).toBeCloseTo(0, 6);
    expect(Math.abs(result.metrics.maxHeight - ideal.maxHeight)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.flightTime - ideal.flightTime)).toBeLessThan(1e-2);
    expect(result.metrics.impactAngleDeg).toBeCloseTo(-90, 6);

    for (const s of result.samples) {
      expect(Number.isFinite(s.x)).toBe(true);
      expect(Number.isFinite(s.y)).toBe(true);
      expect(Number.isFinite(s.vx)).toBe(true);
      expect(Number.isFinite(s.vy)).toBe(true);
      expect(Math.abs(s.x)).toBeLessThan(1e-10);
    }
  });

  it('handles v0 = 0 and y0 = 0 safely without NaN or infinite loop', () => {
    const params: ProjectileParams = {
      v0: 0,
      angleDeg: 45,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0.05,
    };

    const ideal = computeIdealProjectileMetrics(params);
    const result = simulateProjectile(params);

    expect(result.truncated).toBe(false);
    expect(result.samples).toHaveLength(1);
    expect(result.metrics.range).toBe(0);
    expect(result.metrics.maxHeight).toBe(0);
    expect(result.metrics.flightTime).toBe(0);
    expect(result.metrics.impactSpeed).toBe(0);
    expect(result.metrics.impactAngleDeg).toBe(0);
    expect(ideal.flightTime).toBe(0);
    expect(Number.isNaN(result.metrics.range)).toBe(false);
  });

  it('handles v0 = 0 from y0 > 0 as pure free fall', () => {
    const params: ProjectileParams = {
      v0: 0,
      angleDeg: 0,
      y0: 19.62,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const expectedTime = Math.sqrt((2 * params.y0) / params.gravity); // 2.0 s
    const result = simulateProjectile(params);

    expect(result.truncated).toBe(false);
    expect(result.samples[result.samples.length - 1].y).toBe(0);
    expect(Math.abs(result.metrics.flightTime - expectedTime)).toBeLessThan(1e-2);
    expect(Math.abs(result.metrics.impactSpeed - params.gravity * expectedTime)).toBeLessThan(1e-2);
  });

  it('respects maxSteps safety cap to prevent infinite loops', () => {
    const params: ProjectileParams = {
      v0: 50,
      angleDeg: 45,
      y0: 0,
      gravity: 1.62,
      dragCoeff: 0,
    };

    const result = simulateProjectile(params, { dt: 0.01, maxSteps: 10 });
    expect(result.truncated).toBe(true);
    expect(result.samples.length).toBeLessThanOrEqual(11);
  });

  it('uses the exact analytical fast path for default zero-drag runs and conserves specific mechanical energy', () => {
    const params: ProjectileParams = {
      v0: 25,
      angleDeg: 45,
      y0: 10,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const ideal = computeIdealProjectileMetrics(params);
    const expectedSamples = sampleIdealTrajectory(params, 400);
    const result = simulateProjectile(params);

    expect(result.truncated).toBe(false);
    expect(result.metrics).toEqual(ideal);
    expect(result.samples).toEqual(expectedSamples);

    const e0 = 0.5 * params.v0 * params.v0 + params.gravity * params.y0;
    for (const s of result.samples) {
      const energy = 0.5 * s.speed * s.speed + params.gravity * s.y;
      expect(energy).toBeCloseTo(e0, 9);
    }
  });

  it('falls back to numerical RK4 when custom dt or maxSteps is supplied at zero drag', () => {
    const params: ProjectileParams = {
      v0: 25,
      angleDeg: 45,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0,
    };

    const customDtResult = simulateProjectile(params, { dt: 0.05 });
    expect(customDtResult.truncated).toBe(false);
    expect(customDtResult.samples.length).not.toBe(401);
    expect(customDtResult.samples[1].t).toBeCloseTo(0.05, 12);

    const customMaxStepsResult = simulateProjectile(params, { maxSteps: 5 });
    expect(customMaxStepsResult.truncated).toBe(true);
    expect(customMaxStepsResult.samples).toHaveLength(6);
  });

  it('exports parameter definitions and the 4 educational presets', () => {
    expect(PROJECTILE_PARAMETER_DEFS).toHaveLength(5);
    expect(PROJECTILE_PARAMETER_DEFS.map((d) => d.id)).toEqual([
      'v0',
      'angleDeg',
      'y0',
      'gravity',
      'dragCoeff',
    ]);

    expect(PROJECTILE_PRESETS).toHaveLength(4);
    expect(PROJECTILE_PRESETS.map((p) => p.label)).toEqual([
      'Lancio a 45° — Gittata massima',
      'Lancio da una scogliera (y₀ = 25 m)',
      "Confronto con attrito dell'aria",
      'Sulla Luna (g = 1.62 m/s²)',
    ]);
  });
});
