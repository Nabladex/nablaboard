import type { OscillatorSample } from '../../engine/oscillator';

/**
 * Linearly interpolates a precomputed OscillatorSample at time `t`.
 * Zero duplicated physics equations.
 */
export function interpolateOscillatorSample(
  samples: readonly OscillatorSample[],
  time: number,
): OscillatorSample | null {
  if (samples.length === 0) {
    return null;
  }
  if (samples.length === 1 || time <= samples[0].t) {
    return samples[0];
  }
  const last = samples[samples.length - 1];
  if (time >= last.t) {
    return last;
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= time) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = samples[lo];
  const b = samples[hi];
  const dt = b.t - a.t;
  const alpha = dt > 1e-12 ? (time - a.t) / dt : 0;

  return {
    t: time,
    x: a.x + alpha * (b.x - a.x),
    v: a.v + alpha * (b.v - a.v),
    a: a.a + alpha * (b.a - a.a),
    kineticEnergy: a.kineticEnergy + alpha * (b.kineticEnergy - a.kineticEnergy),
    potentialEnergy: a.potentialEnergy + alpha * (b.potentialEnergy - a.potentialEnergy),
    totalEnergy: a.totalEnergy + alpha * (b.totalEnergy - a.totalEnergy),
    dissipatedEnergy: a.dissipatedEnergy + alpha * (b.dissipatedEnergy - a.dissipatedEnergy),
  };
}
