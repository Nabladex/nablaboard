import { describe, expect, it } from 'vitest';
import {
  GRAVITY_STANDARD,
  degToRad,
  parabolicRange,
  parabolicTrajectoryY,
} from './index';

describe('engine pure physics helpers', () => {
  it('converts degrees to radians accurately', () => {
    expect(degToRad(0)).toBe(0);
    expect(degToRad(90)).toBeCloseTo(Math.PI / 2, 10);
    expect(degToRad(180)).toBeCloseTo(Math.PI, 10);
  });

  it('returns y = 0 at launch origin and at horizontal range', () => {
    const v0 = 20;
    const angle = degToRad(45);
    const range = parabolicRange(v0, angle, GRAVITY_STANDARD);

    expect(range).toBeCloseTo((v0 * v0) / GRAVITY_STANDARD, 6);
    expect(parabolicTrajectoryY(0, v0, angle)).toBeCloseTo(0, 10);
    expect(parabolicTrajectoryY(range, v0, angle)).toBeCloseTo(0, 6);
  });
});
