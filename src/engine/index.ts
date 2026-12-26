/**
 * NablaBoard pure math & physics engine.
 *
 * RULE: This directory MUST contain pure TypeScript logic only.
 * Zero React, DOM, browser storage, or Zustand imports are allowed here.
 */

export const GRAVITY_STANDARD = 9.81;

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function parabolicTrajectoryY(
  x: number,
  v0: number,
  angleRad: number,
  g: number = GRAVITY_STANDARD,
): number {
  const cosTheta = Math.cos(angleRad);
  if (v0 <= 0 || Math.abs(cosTheta) < 1e-12) {
    return Number.NaN;
  }
  const tanTheta = Math.tan(angleRad);
  return x * tanTheta - (g * x * x) / (2 * v0 * v0 * cosTheta * cosTheta);
}

export function parabolicRange(
  v0: number,
  angleRad: number,
  g: number = GRAVITY_STANDARD,
): number {
  if (v0 <= 0 || g <= 0) {
    return 0;
  }
  return (v0 * v0 * Math.sin(2 * angleRad)) / g;
}

export * from './types';
export * from './integrators';
export * from './projectile';
export * from './oscillator';
export * from './calculus';
