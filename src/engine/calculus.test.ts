import { describe, expect, it } from 'vitest';
import {
  CALCULUS_FUNCTION_LABELS,
  CALCULUS_PARAMETER_DEFS,
  CALCULUS_PRESETS,
  computeExactIntegral,
  computeRiemannIntegral,
  computeTangentLine,
  computeTangentLineFromEvaluation,
  evaluateCalculusFunction,
  formatCalculusLatex,
  numericalDerivative,
  resolveCalculusDomain,
  sampleCalculusCurve,
  simulateCalculus,
  type CalculusFunctionId,
  type CalculusParams,
  type RiemannMethod,
} from './calculus';

function makeParams(overrides: Partial<CalculusParams> = {}): CalculusParams {
  return {
    functionId: 'polynomial',
    a: 0,
    b: 1,
    c: 0,
    xPoint: 1,
    intervalStart: 0,
    intervalEnd: 2,
    riemannCount: 10,
    riemannMethod: 'midpoint',
    ...overrides,
  };
}

describe('evaluateCalculusFunction & numericalDerivative', () => {
  const families: Array<{ name: CalculusFunctionId; params: CalculusParams }> = [
    {
      name: 'polynomial',
      params: makeParams({ functionId: 'polynomial', a: 0.5, b: -1.2, c: 2.3 }),
    },
    {
      name: 'trig',
      params: makeParams({ functionId: 'trig', a: 2.4, b: 1.5, c: -0.7 }),
    },
    {
      name: 'exponential',
      params: makeParams({ functionId: 'exponential', a: 1.3, b: -0.8, c: 0.5 }),
    },
    {
      name: 'rational',
      params: makeParams({ functionId: 'rational', a: 3.1, b: 1.25, c: -0.4 }),
    },
  ];

  const samplePoints = [-1.5, -0.4, 0, 0.7, 1.8];

  for (const family of families) {
    it(`matches numerical first and second derivatives for ${family.name}`, () => {
      const f = (x: number) => evaluateCalculusFunction(family.params, x).y;
      const df = (x: number) =>
        evaluateCalculusFunction(family.params, x).derivative;

      for (const x of samplePoints) {
        const evalResult = evaluateCalculusFunction(family.params, x);
        const numFirst = numericalDerivative(f, x);
        const numSecond = numericalDerivative(df, x);

        expect(Math.abs(evalResult.derivative - numFirst)).toBeLessThan(1e-5);
        expect(Math.abs(evalResult.secondDerivative - numSecond)).toBeLessThan(
          1e-5,
        );
      }
    });
  }
});

describe('computeTangentLine', () => {
  it('passes exactly through (x0, f(x0)) with slope equal to f\'(x0)', () => {
    const params = makeParams({
      functionId: 'polynomial',
      a: 0.25,
      b: -0.5,
      c: 1.5,
      xPoint: 1.2,
    });
    const evalAtX0 = evaluateCalculusFunction(params, params.xPoint);
    const tangent = computeTangentLine(params);

    expect(tangent.x0).toBe(evalAtX0.x);
    expect(tangent.y0).toBe(evalAtX0.y);
    expect(tangent.slope).toBe(evalAtX0.derivative);
    expect(tangent.slope * tangent.x0 + tangent.intercept).toBeCloseTo(
      tangent.y0,
      12,
    );
    expect(tangent.equationLatex.startsWith('y = ')).toBe(true);
  });

  it('produces clean LaTeX for unit slope and zero intercept', () => {
    const params = makeParams({
      functionId: 'polynomial',
      a: 0,
      b: 0.5,
      c: 0,
      xPoint: 1,
    });
    const tangent = computeTangentLine(params);
    expect(tangent.slope).toBeCloseTo(1, 12);
    expect(tangent.intercept).toBeCloseTo(-0.5, 12);
    expect(tangent.equationLatex).toBe('y = x - 0.5');
  });
});

describe('computeExactIntegral', () => {
  it('computes ∫₀² x² dx = 8/3', () => {
    const params = makeParams({
      functionId: 'polynomial',
      a: 0,
      b: 1,
      c: 0,
      intervalStart: 0,
      intervalEnd: 2,
    });
    expect(computeExactIntegral(params)).toBeCloseTo(8 / 3, 12);
  });

  it('computes ∫₀^π sin(x) dx = 2', () => {
    const params = makeParams({
      functionId: 'trig',
      a: 1,
      b: 1,
      c: 0,
      intervalStart: 0,
      intervalEnd: Math.PI,
    });
    expect(computeExactIntegral(params)).toBeCloseTo(2, 12);
  });

  it('computes ∫₀¹ e^x dx = e - 1', () => {
    const params = makeParams({
      functionId: 'exponential',
      a: 1,
      b: 1,
      c: 0,
      intervalStart: 0,
      intervalEnd: 1,
    });
    expect(computeExactIntegral(params)).toBeCloseTo(Math.E - 1, 12);
  });

  it('computes ∫₋₁¹ 1/(1+x²) dx = π/2', () => {
    const params = makeParams({
      functionId: 'rational',
      a: 1,
      b: 1,
      c: 0,
      intervalStart: -1,
      intervalEnd: 1,
    });
    expect(computeExactIntegral(params)).toBeCloseTo(Math.PI / 2, 12);
  });
});

describe('computeRiemannIntegral', () => {
  const methods: RiemannMethod[] = ['left', 'right', 'midpoint', 'trapezoid'];

  for (const method of methods) {
    it(`converges clearly as riemannCount increases for '${method}'`, () => {
      const coarse = computeRiemannIntegral(
        makeParams({
          functionId: 'exponential',
          a: 1,
          b: 1,
          c: 0,
          intervalStart: 0,
          intervalEnd: 2,
          riemannCount: 4,
          riemannMethod: method,
        }),
      );
      const fine = computeRiemannIntegral(
        makeParams({
          functionId: 'exponential',
          a: 1,
          b: 1,
          c: 0,
          intervalStart: 0,
          intervalEnd: 2,
          riemannCount: 40,
          riemannMethod: method,
        }),
      );

      expect(coarse.partitions).toHaveLength(4);
      expect(fine.partitions).toHaveLength(40);
      expect(fine.absoluteError).toBeLessThan(coarse.absoluteError);
      expect(fine.absoluteError).toBeLessThan(coarse.absoluteError * 0.2);
      expect(fine.relativeError).toBeLessThan(coarse.relativeError);
    });
  }

  it('is exact on linear functions for the trapezoid method', () => {
    const result = computeRiemannIntegral(
      makeParams({
        functionId: 'polynomial',
        a: 0,
        b: 0,
        c: 2.5,
        intervalStart: -1,
        intervalEnd: 4,
        riemannCount: 3,
        riemannMethod: 'trapezoid',
      }),
    );

    expect(result.approximateArea).toBeCloseTo(result.exactArea, 12);
    expect(result.absoluteError).toBeLessThan(1e-12);
  });
});

describe('edge cases', () => {
  it('handles b = 0 without NaN in trig, exponential, and rational families', () => {
    const trig = makeParams({
      functionId: 'trig',
      a: 3,
      b: 0,
      c: 2,
      intervalStart: -1,
      intervalEnd: 3,
    });
    expect(computeExactIntegral(trig)).toBeCloseTo(2 * 4, 12);
    expect(evaluateCalculusFunction(trig, 1.5).y).toBeCloseTo(2, 12);
    expect(Number.isFinite(computeRiemannIntegral(trig).approximateArea)).toBe(
      true,
    );

    const exp = makeParams({
      functionId: 'exponential',
      a: 3,
      b: 0,
      c: 2,
      intervalStart: -1,
      intervalEnd: 3,
    });
    expect(computeExactIntegral(exp)).toBeCloseTo(5 * 4, 12);
    expect(evaluateCalculusFunction(exp, 1.5).y).toBeCloseTo(5, 12);
    expect(Number.isFinite(computeRiemannIntegral(exp).approximateArea)).toBe(
      true,
    );

    const rat = makeParams({
      functionId: 'rational',
      a: 3,
      b: 0,
      c: 2,
      intervalStart: -1,
      intervalEnd: 3,
    });
    expect(computeExactIntegral(rat)).toBeCloseTo(5 * 4, 12);
    expect(evaluateCalculusFunction(rat, 1.5).y).toBeCloseTo(5, 12);
    expect(Number.isFinite(computeRiemannIntegral(rat).approximateArea)).toBe(
      true,
    );
  });

  it('returns zero area and empty partitions when intervalStart === intervalEnd', () => {
    const params = makeParams({
      functionId: 'trig',
      a: 2,
      b: 1,
      c: 0,
      intervalStart: 1.5,
      intervalEnd: 1.5,
    });
    const result = computeRiemannIntegral(params);
    expect(result.partitions).toHaveLength(0);
    expect(result.exactArea).toBe(0);
    expect(result.approximateArea).toBe(0);
    expect(result.absoluteError).toBe(0);
    expect(result.relativeError).toBe(0);
  });

  it('reverses integral sign without NaN when intervalStart > intervalEnd', () => {
    const forward = computeRiemannIntegral(
      makeParams({
        functionId: 'rational',
        a: 2,
        b: 1,
        c: 0,
        intervalStart: -1,
        intervalEnd: 2,
        riemannCount: 16,
        riemannMethod: 'midpoint',
      }),
    );
    const backward = computeRiemannIntegral(
      makeParams({
        functionId: 'rational',
        a: 2,
        b: 1,
        c: 0,
        intervalStart: 2,
        intervalEnd: -1,
        riemannCount: 16,
        riemannMethod: 'midpoint',
      }),
    );

    expect(Number.isFinite(backward.exactArea)).toBe(true);
    expect(Number.isFinite(backward.approximateArea)).toBe(true);
    expect(backward.exactArea).toBeCloseTo(-forward.exactArea, 12);
    expect(backward.approximateArea).toBeCloseTo(-forward.approximateArea, 12);
  });
});

describe('formatCalculusLatex & metadata & simulateCalculus', () => {
  it('formats readable LaTeX without redundant unit coefficients or double signs', () => {
    const poly = formatCalculusLatex(
      makeParams({ functionId: 'polynomial', a: 1, b: -1, c: -2 }),
    );
    expect(poly.functionLatex).toBe('f(x) = x^3 - x^2 - 2x');
    expect(poly.derivativeLatex).toBe("f'(x) = 3x^2 - 2x - 2");

    const trig = formatCalculusLatex(
      makeParams({ functionId: 'trig', a: 1, b: 1, c: 0 }),
    );
    expect(trig.functionLatex).toBe('f(x) = \\sin(x)');
    expect(trig.derivativeLatex).toBe("f'(x) = \\cos(x)");

    const exp = formatCalculusLatex(
      makeParams({ functionId: 'exponential', a: -1, b: 2, c: 1 }),
    );
    expect(exp.functionLatex).toBe('f(x) = -e^{2x} + 1');
    expect(exp.derivativeLatex).toBe("f'(x) = -2e^{2x}");
  });

  it('exposes all 4 function labels, 7 parameter definitions, and 4 didactic presets', () => {
    expect(Object.keys(CALCULUS_FUNCTION_LABELS)).toEqual([
      'polynomial',
      'trig',
      'exponential',
      'rational',
    ]);
    expect(CALCULUS_PARAMETER_DEFS).toHaveLength(7);
    expect(CALCULUS_PRESETS).toHaveLength(4);
  });

  it('runs simulateCalculus cleanly for every didactic preset', () => {
    for (const preset of CALCULUS_PRESETS) {
      const sim = simulateCalculus(preset.params, { sampleCount: 100 });
      expect(sim.domain[1]).toBeGreaterThan(sim.domain[0]);
      expect(sim.samples).toHaveLength(100);
      expect(sim.tangent.x0).toBe(preset.params.xPoint);
      expect(Number.isFinite(sim.integral.exactArea)).toBe(true);
      expect(Number.isFinite(sim.integral.approximateArea)).toBe(true);
      expect(sim.functionLatex.length).toBeGreaterThan(0);
      expect(sim.derivativeLatex.length).toBeGreaterThan(0);
    }
  });
});

describe('split stage helpers (resolveCalculusDomain, sampleCalculusCurve, computeTangentLineFromEvaluation)', () => {
  it('keeps resolved domain invariant while xPoint stays inside [min(x1, x2, -2), max(x1, x2, 2)] and expands outside', () => {
    const base = { intervalStart: 0, intervalEnd: 3, xPoint: 2 };
    const initialDomain = resolveCalculusDomain(base);

    expect(resolveCalculusDomain({ ...base, xPoint: -2 })).toEqual(initialDomain);
    expect(resolveCalculusDomain({ ...base, xPoint: 0 })).toEqual(initialDomain);
    expect(resolveCalculusDomain({ ...base, xPoint: 1.5 })).toEqual(initialDomain);
    expect(resolveCalculusDomain({ ...base, xPoint: 3 })).toEqual(initialDomain);

    const expandedHigh = resolveCalculusDomain({ ...base, xPoint: 4.5 });
    expect(expandedHigh[1]).toBeGreaterThan(initialDomain[1]);
    expect(expandedHigh).toEqual(
      simulateCalculus(makeParams({ intervalStart: 0, intervalEnd: 3, xPoint: 4.5 })).domain,
    );

    const expandedLow = resolveCalculusDomain({ ...base, xPoint: -4 });
    expect(expandedLow[0]).toBeLessThan(initialDomain[0]);
    expect(expandedLow).toEqual(
      simulateCalculus(makeParams({ intervalStart: 0, intervalEnd: 3, xPoint: -4 })).domain,
    );
  });

  it('matches simulateCalculus exactly when composing stage helpers across all presets and families', () => {
    const cases: CalculusParams[] = [
      ...CALCULUS_PRESETS.map((preset) => preset.params),
      makeParams({ functionId: 'exponential', a: 1.2, b: 0.4, c: -0.5, xPoint: 4.2 }),
      makeParams({ functionId: 'trig', a: 2, b: 1.5, c: 0.3, xPoint: -3.8 }),
    ];

    for (const params of cases) {
      const full = simulateCalculus(params);
      const domain = resolveCalculusDomain(params);
      const samples = sampleCalculusCurve(params, domain);
      const evaluation = evaluateCalculusFunction(params, params.xPoint);
      const tangent = computeTangentLineFromEvaluation(evaluation);
      const integral = computeRiemannIntegral(params);
      const { functionLatex, derivativeLatex } = formatCalculusLatex(params);

      expect(domain).toEqual(full.domain);
      expect(samples).toEqual(full.samples);
      expect(samples).toHaveLength(240);
      expect(tangent).toEqual(full.tangent);
      expect(integral).toEqual(full.integral);
      expect(functionLatex).toBe(full.functionLatex);
      expect(derivativeLatex).toBe(full.derivativeLatex);
    }
  });
});
