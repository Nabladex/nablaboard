/**
 * Pure mathematics engine for Derivatives and Riemann Integrals ("Derivate e Integrali").
 *
 * Supported function families:
 *   - 'polynomial':  f(x) = a*x^3 + b*x^2 + c*x
 *   - 'trig':        f(x) = a*sin(b*x) + c
 *   - 'exponential': f(x) = a*e^(b*x) + c
 *   - 'rational':    f(x) = a / (1 + (b*x)^2) + c
 *
 * RULE: Pure, deterministic TypeScript only. Zero React, DOM, or UI dependencies.
 */

import type { ParameterDefinition, SimulationPreset } from './types';

export type CalculusFunctionId =
  | 'polynomial'
  | 'trig'
  | 'exponential'
  | 'rational';

export type RiemannMethod = 'left' | 'right' | 'midpoint' | 'trapezoid';

export interface CalculusParams {
  functionId: CalculusFunctionId;
  a: number;
  b: number;
  c: number;
  /** Abscissa x₀ of the tangency point. */
  xPoint: number;
  /** Lower integration bound x₁. */
  intervalStart: number;
  /** Upper integration bound x₂. */
  intervalEnd: number;
  /** Number of Riemann subintervals n (integer >= 1). */
  riemannCount: number;
  /** Riemann approximation method. */
  riemannMethod: RiemannMethod;
}

export interface FunctionEvaluation {
  x: number;
  y: number;
  derivative: number;
  secondDerivative: number;
}

export interface TangentLineResult {
  x0: number;
  y0: number;
  slope: number;
  intercept: number;
  equationLatex: string;
}

export interface RiemannPartition {
  index: number;
  xLeft: number;
  xRight: number;
  width: number;
  sampleX: number;
  height: number;
  yLeft: number;
  yRight: number;
  area: number;
}

export interface IntegralResult {
  partitions: RiemannPartition[];
  approximateArea: number;
  exactArea: number;
  absoluteError: number;
  relativeError: number;
}

export interface CalculusSamplePoint {
  x: number;
  y: number;
  derivative: number;
}

export interface CalculusSimulationOptions {
  /** Optional explicit sampling domain [xMin, xMax]. */
  domain?: [number, number];
  /** Number of curve sample points (>= 2). Default: 240. */
  sampleCount?: number;
}

export interface CalculusSimulationResult {
  params: CalculusParams;
  domain: [number, number];
  samples: CalculusSamplePoint[];
  tangent: TangentLineResult;
  integral: IntegralResult;
  functionLatex: string;
  derivativeLatex: string;
}

const ZERO_EPSILON = 1e-12;
const DEFAULT_DERIVATIVE_STEP = 1e-6;
const DEFAULT_SAMPLE_COUNT = 240;

function normalizeZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) < 1e-15 ? 0 : value;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? normalizeZero(value) : fallback;
}

export function sanitizeCalculusParams(params: CalculusParams): CalculusParams {
  const rawCount = Number.isFinite(params.riemannCount)
    ? Math.round(params.riemannCount)
    : 1;
  return {
    functionId: params.functionId,
    a: finiteOr(params.a, 0),
    b: finiteOr(params.b, 0),
    c: finiteOr(params.c, 0),
    xPoint: finiteOr(params.xPoint, 0),
    intervalStart: finiteOr(params.intervalStart, 0),
    intervalEnd: finiteOr(params.intervalEnd, 0),
    riemannCount: Math.max(1, rawCount),
    riemannMethod: params.riemannMethod,
  };
}

const sanitizeParams = sanitizeCalculusParams;

function formatNumber(value: number, maxDecimals = 2): string {
  const clean = normalizeZero(value);
  if (Math.abs(clean) < 1e-9) {
    return '0';
  }
  const rounded = Number(clean.toFixed(maxDecimals));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function formatLeadingCoeff(coeff: number, variable: string): string {
  const clean = Number(normalizeZero(coeff).toFixed(2));
  if (clean === 1) return variable;
  if (clean === -1) return `-${variable}`;
  return `${formatNumber(clean)}${variable}`;
}

function formatLinearTerms(
  terms: Array<{ coeff: number; body: string }>,
): string {
  const parts: string[] = [];

  for (const term of terms) {
    const clean = Number(normalizeZero(term.coeff).toFixed(2));
    if (Math.abs(clean) < 1e-9) {
      continue;
    }

    const absVal = Math.abs(clean);
    const isUnit = Math.abs(absVal - 1) < 1e-9;
    const magnitude =
      term.body.length === 0
        ? formatNumber(absVal)
        : isUnit
          ? term.body
          : `${formatNumber(absVal)}${term.body}`;

    if (parts.length === 0) {
      parts.push(clean < 0 ? `-${magnitude}` : magnitude);
    } else {
      parts.push(clean < 0 ? `- ${magnitude}` : `+ ${magnitude}`);
    }
  }

  return parts.length > 0 ? parts.join(' ') : '0';
}

function formatArgument(b: number): string {
  const cleanB = Number(normalizeZero(b).toFixed(2));
  if (Math.abs(cleanB - 1) < 1e-9) return 'x';
  if (Math.abs(cleanB + 1) < 1e-9) return '-x';
  return `${formatNumber(cleanB)}x`;
}

/**
 * Exact analytical evaluation of f(x), f'(x), and f''(x) for the selected family.
 */
export function evaluateCalculusFunction(
  params: CalculusParams,
  x: number,
): FunctionEvaluation {
  const { functionId, a, b, c } = sanitizeParams(params);
  const safeX = finiteOr(x, 0);

  switch (functionId) {
    case 'polynomial': {
      const y = a * safeX * safeX * safeX + b * safeX * safeX + c * safeX;
      const derivative = 3 * a * safeX * safeX + 2 * b * safeX + c;
      const secondDerivative = 6 * a * safeX + 2 * b;
      return {
        x: safeX,
        y: normalizeZero(y),
        derivative: normalizeZero(derivative),
        secondDerivative: normalizeZero(secondDerivative),
      };
    }

    case 'trig': {
      const bx = b * safeX;
      const sinBx = Math.sin(bx);
      const cosBx = Math.cos(bx);
      return {
        x: safeX,
        y: normalizeZero(a * sinBx + c),
        derivative: normalizeZero(a * b * cosBx),
        secondDerivative: normalizeZero(-a * b * b * sinBx),
      };
    }

    case 'exponential': {
      const expBx = Math.exp(b * safeX);
      return {
        x: safeX,
        y: normalizeZero(a * expBx + c),
        derivative: normalizeZero(a * b * expBx),
        secondDerivative: normalizeZero(a * b * b * expBx),
      };
    }

    case 'rational': {
      const b2 = b * b;
      const bx = b * safeX;
      const denom = 1 + bx * bx;
      const denom2 = denom * denom;
      const denom3 = denom2 * denom;
      const y = a / denom + c;
      const derivative = (-2 * a * b2 * safeX) / denom2;
      const secondDerivative = (2 * a * b2 * (3 * b2 * safeX * safeX - 1)) / denom3;
      return {
        x: safeX,
        y: normalizeZero(y),
        derivative: normalizeZero(derivative),
        secondDerivative: normalizeZero(secondDerivative),
      };
    }
  }
}

/**
 * Centered finite-difference derivative for numerical verification:
 *   f'(x) ≈ (f(x + h) - f(x - h)) / (2h)
 */
export function numericalDerivative(
  fn: (x: number) => number,
  x: number,
  h: number = DEFAULT_DERIVATIVE_STEP,
): number {
  const step = Math.max(1e-12, Number.isFinite(h) ? Math.abs(h) : DEFAULT_DERIVATIVE_STEP);
  return normalizeZero((fn(x + step) - fn(x - step)) / (2 * step));
}

/**
 * Evaluates a clean LaTeX string for the tangent line y = m*x + q.
 */
function formatTangentEquationLatex(slope: number, intercept: number): string {
  const rhs = formatLinearTerms([
    { coeff: slope, body: 'x' },
    { coeff: intercept, body: '' },
  ]);
  return `y = ${rhs}`;
}

/**
 * Builds the tangent line result from a precomputed FunctionEvaluation at x₀.
 */
export function computeTangentLineFromEvaluation(
  evaluation: FunctionEvaluation,
): TangentLineResult {
  const x0 = finiteOr(evaluation.x, 0);
  const y0 = finiteOr(evaluation.y, 0);
  const slope = finiteOr(evaluation.derivative, 0);
  const intercept = normalizeZero(y0 - slope * x0);

  return {
    x0,
    y0,
    slope,
    intercept,
    equationLatex: formatTangentEquationLatex(slope, intercept),
  };
}

/**
 * Computes the tangent line to f(x) at x = params.xPoint.
 */
export function computeTangentLine(params: CalculusParams): TangentLineResult {
  const safeParams = sanitizeParams(params);
  const evaluation = evaluateCalculusFunction(safeParams, safeParams.xPoint);
  return computeTangentLineFromEvaluation(evaluation);
}

/**
 * Evaluates an antiderivative F(x) of the selected function family.
 * Handles edge case b = 0 analytically without division by zero or NaN.
 */
function evaluateAntiderivative(params: CalculusParams, x: number): number {
  const { functionId, a, b, c } = params;

  switch (functionId) {
    case 'polynomial': {
      const x2 = x * x;
      const x3 = x2 * x;
      const x4 = x3 * x;
      return (a * x4) / 4 + (b * x3) / 3 + (c * x2) / 2;
    }

    case 'trig': {
      if (Math.abs(b) < ZERO_EPSILON) {
        return c * x;
      }
      return -(a / b) * Math.cos(b * x) + c * x;
    }

    case 'exponential': {
      if (Math.abs(b) < ZERO_EPSILON) {
        return (a + c) * x;
      }
      return (a / b) * Math.exp(b * x) + c * x;
    }

    case 'rational': {
      if (Math.abs(b) < ZERO_EPSILON) {
        return (a + c) * x;
      }
      return (a / b) * Math.atan(b * x) + c * x;
    }
  }
}

/**
 * Exact definite integral ∫_{intervalStart}^{intervalEnd} f(x) dx
 * computed via the Fundamental Theorem of Calculus F(x₂) - F(x₁).
 */
export function computeExactIntegral(params: CalculusParams): number {
  const safeParams = sanitizeParams(params);
  if (Math.abs(safeParams.intervalEnd - safeParams.intervalStart) < ZERO_EPSILON) {
    return 0;
  }
  const fStart = evaluateAntiderivative(safeParams, safeParams.intervalStart);
  const fEnd = evaluateAntiderivative(safeParams, safeParams.intervalEnd);
  return normalizeZero(fEnd - fStart);
}

/**
 * Computes Riemann partitions and compares the approximate integral against
 * the exact analytical integral.
 *
 * Supports: 'left', 'right', 'midpoint', 'trapezoid'.
 * Preserves orientation sign when intervalStart > intervalEnd.
 */
export function computeRiemannIntegral(params: CalculusParams): IntegralResult {
  const safeParams = sanitizeParams(params);
  const { intervalStart, intervalEnd, riemannCount: n, riemannMethod } = safeParams;
  const exactArea = computeExactIntegral(safeParams);

  if (Math.abs(intervalEnd - intervalStart) < ZERO_EPSILON) {
    return {
      partitions: [],
      approximateArea: 0,
      exactArea: 0,
      absoluteError: 0,
      relativeError: 0,
    };
  }

  const width = (intervalEnd - intervalStart) / n;
  const partitions: RiemannPartition[] = [];
  let approximateArea = 0;

  for (let i = 0; i < n; i += 1) {
    const xLeft = intervalStart + i * width;
    const xRight = i === n - 1 ? intervalEnd : xLeft + width;
    const yLeft = evaluateCalculusFunction(safeParams, xLeft).y;
    const yRight = evaluateCalculusFunction(safeParams, xRight).y;

    let sampleX: number;
    let height: number;

    switch (riemannMethod) {
      case 'left':
        sampleX = xLeft;
        height = yLeft;
        break;
      case 'right':
        sampleX = xRight;
        height = yRight;
        break;
      case 'midpoint':
        sampleX = (xLeft + xRight) / 2;
        height = evaluateCalculusFunction(safeParams, sampleX).y;
        break;
      case 'trapezoid':
        sampleX = (xLeft + xRight) / 2;
        height = (yLeft + yRight) / 2;
        break;
    }

    const area = normalizeZero(height * width);
    approximateArea += area;

    partitions.push({
      index: i,
      xLeft: normalizeZero(xLeft),
      xRight: normalizeZero(xRight),
      width: normalizeZero(width),
      sampleX: normalizeZero(sampleX),
      height: normalizeZero(height),
      yLeft: normalizeZero(yLeft),
      yRight: normalizeZero(yRight),
      area,
    });
  }

  const approxClean = normalizeZero(approximateArea);
  const absoluteError = normalizeZero(Math.abs(approxClean - exactArea));
  const relativeError =
    Math.abs(exactArea) < ZERO_EPSILON
      ? 0
      : normalizeZero(absoluteError / Math.abs(exactArea));

  return {
    partitions,
    approximateArea: approxClean,
    exactArea,
    absoluteError,
    relativeError,
  };
}

/**
 * Formats clean, readable LaTeX formulas for f(x) and f'(x).
 */
export function formatCalculusLatex(params: CalculusParams): {
  functionLatex: string;
  derivativeLatex: string;
} {
  const { functionId, a, b, c } = sanitizeParams(params);

  switch (functionId) {
    case 'polynomial': {
      const fBody = formatLinearTerms([
        { coeff: a, body: 'x^3' },
        { coeff: b, body: 'x^2' },
        { coeff: c, body: 'x' },
      ]);
      const dfBody = formatLinearTerms([
        { coeff: 3 * a, body: 'x^2' },
        { coeff: 2 * b, body: 'x' },
        { coeff: c, body: '' },
      ]);
      return {
        functionLatex: `f(x) = ${fBody}`,
        derivativeLatex: `f'(x) = ${dfBody}`,
      };
    }

    case 'trig': {
      if (Math.abs(a) < ZERO_EPSILON || Math.abs(b) < ZERO_EPSILON) {
        return {
          functionLatex: `f(x) = ${formatNumber(c)}`,
          derivativeLatex: `f'(x) = 0`,
        };
      }
      const arg = formatArgument(b);
      const fBody = formatLinearTerms([
        { coeff: a, body: `\\sin(${arg})` },
        { coeff: c, body: '' },
      ]);
      const dfBody = formatLinearTerms([
        { coeff: a * b, body: `\\cos(${arg})` },
      ]);
      return {
        functionLatex: `f(x) = ${fBody}`,
        derivativeLatex: `f'(x) = ${dfBody}`,
      };
    }

    case 'exponential': {
      if (Math.abs(a) < ZERO_EPSILON) {
        return {
          functionLatex: `f(x) = ${formatNumber(c)}`,
          derivativeLatex: `f'(x) = 0`,
        };
      }
      if (Math.abs(b) < ZERO_EPSILON) {
        return {
          functionLatex: `f(x) = ${formatNumber(a + c)}`,
          derivativeLatex: `f'(x) = 0`,
        };
      }
      const exponent = formatArgument(b);
      const fBody = formatLinearTerms([
        { coeff: a, body: `e^{${exponent}}` },
        { coeff: c, body: '' },
      ]);
      const dfBody = formatLinearTerms([
        { coeff: a * b, body: `e^{${exponent}}` },
      ]);
      return {
        functionLatex: `f(x) = ${fBody}`,
        derivativeLatex: `f'(x) = ${dfBody}`,
      };
    }

    case 'rational': {
      if (Math.abs(a) < ZERO_EPSILON) {
        return {
          functionLatex: `f(x) = ${formatNumber(c)}`,
          derivativeLatex: `f'(x) = 0`,
        };
      }
      if (Math.abs(b) < ZERO_EPSILON) {
        return {
          functionLatex: `f(x) = ${formatNumber(a + c)}`,
          derivativeLatex: `f'(x) = 0`,
        };
      }
      const absB = Math.abs(Number(normalizeZero(b).toFixed(2)));
      const b2 = Number((b * b).toFixed(2));
      const innerDenom =
        Math.abs(absB - 1) < 1e-9 ? '1 + x^2' : `1 + (${formatArgument(b)})^2`;
      const fSign = a < 0 ? '-' : '';
      const fFrac = `${fSign}\\frac{${formatNumber(Math.abs(a))}}{${innerDenom}}`;
      const cClean = Number(normalizeZero(c).toFixed(2));
      const fTail =
        Math.abs(cClean) < 1e-9
          ? ''
          : cClean < 0
            ? ` - ${formatNumber(Math.abs(cClean))}`
            : ` + ${formatNumber(cClean)}`;

      const numCoeff = -2 * a * b2;
      const dfSign = numCoeff < 0 ? '-' : '';
      const dfNumerator = formatLeadingCoeff(Math.abs(numCoeff), 'x');
      const dfDenomInner =
        Math.abs(absB - 1) < 1e-9 ? '1 + x^2' : `1 + ${formatNumber(b2)}x^2`;

      return {
        functionLatex: `f(x) = ${fFrac}${fTail}`,
        derivativeLatex: `f'(x) = ${dfSign}\\frac{${dfNumerator}}{(${dfDenomInner})^2}`,
      };
    }
  }
}

/**
 * Resolves the active horizontal sampling domain [xMin, xMax] from the
 * integration interval, tangency point x₀, and [-2, 2] anchor range.
 */
export function resolveCalculusDomain(
  params: Pick<CalculusParams, 'intervalStart' | 'intervalEnd' | 'xPoint'>,
  explicitDomain?: [number, number],
): [number, number] {
  if (
    explicitDomain &&
    Number.isFinite(explicitDomain[0]) &&
    Number.isFinite(explicitDomain[1]) &&
    explicitDomain[1] > explicitDomain[0]
  ) {
    return [explicitDomain[0], explicitDomain[1]];
  }

  const intervalStart = finiteOr(params.intervalStart, 0);
  const intervalEnd = finiteOr(params.intervalEnd, 0);
  const xPoint = finiteOr(params.xPoint, 0);

  const minAnchor = Math.min(intervalStart, intervalEnd, xPoint, -2);
  const maxAnchor = Math.max(intervalStart, intervalEnd, xPoint, 2);
  const span = Math.max(4, maxAnchor - minAnchor);
  const pad = span * 0.25;
  return [normalizeZero(minAnchor - pad), normalizeZero(maxAnchor + pad)];
}

/**
 * Samples f(x) and f'(x) uniformly across the provided horizontal domain.
 */
export function sampleCalculusCurve(
  params: Pick<CalculusParams, 'functionId' | 'a' | 'b' | 'c'>,
  domain: readonly [number, number],
  sampleCount: number = DEFAULT_SAMPLE_COUNT,
): CalculusSamplePoint[] {
  const safeCount = Math.max(
    2,
    Math.round(Number.isFinite(sampleCount) ? sampleCount : DEFAULT_SAMPLE_COUNT),
  );
  const safeParams = sanitizeParams({
    functionId: params.functionId,
    a: params.a,
    b: params.b,
    c: params.c,
    xPoint: 0,
    intervalStart: 0,
    intervalEnd: 0,
    riemannCount: 1,
    riemannMethod: 'midpoint',
  });
  const xMin = finiteOr(domain[0], -2);
  const xMax = finiteOr(domain[1], 2);
  const samples: CalculusSamplePoint[] = [];
  const step = (xMax - xMin) / (safeCount - 1);

  for (let i = 0; i < safeCount; i += 1) {
    const x = i === safeCount - 1 ? xMax : xMin + i * step;
    const evaluation = evaluateCalculusFunction(safeParams, x);
    samples.push({
      x: evaluation.x,
      y: evaluation.y,
      derivative: evaluation.derivative,
    });
  }

  return samples;
}

/**
 * Full simulation pipeline for the Derivatives & Integrals module.
 */
export function simulateCalculus(
  params: CalculusParams,
  options: CalculusSimulationOptions = {},
): CalculusSimulationResult {
  const safeParams = sanitizeParams(params);
  const domain = resolveCalculusDomain(safeParams, options.domain);
  const samples = sampleCalculusCurve(safeParams, domain, options.sampleCount);
  const tangent = computeTangentLine(safeParams);
  const integral = computeRiemannIntegral(safeParams);
  const { functionLatex, derivativeLatex } = formatCalculusLatex(safeParams);

  return {
    params: safeParams,
    domain,
    samples,
    tangent,
    integral,
    functionLatex,
    derivativeLatex,
  };
}

export const CALCULUS_FUNCTION_LABELS: Record<
  CalculusFunctionId,
  { label: string; formulaLatex: string; description: string }
> = {
  polynomial: {
    label: 'Polinomiale (cubica / parabola)',
    formulaLatex: 'f(x) = a x^3 + b x^2 + c x',
    description: 'Con a = 0 si riduce a una parabola passante per l’origine.',
  },
  trig: {
    label: 'Trigonometrica (sinusoide)',
    formulaLatex: 'f(x) = a \\sin(b x) + c',
    description: 'Onda periodica ideale per osservare area netta con segno.',
  },
  exponential: {
    label: 'Esponenziale',
    formulaLatex: 'f(x) = a e^{b x} + c',
    description: 'Crescita o decadimento esponenziale con derivata proporzionale.',
  },
  rational: {
    label: 'Razionale a campana',
    formulaLatex: 'f(x) = \\frac{a}{1 + (b x)^2} + c',
    description: 'Funzione liscia la cui primitiva analitica coinvolge arctan.',
  },
};

export const CALCULUS_PARAMETER_DEFS: readonly ParameterDefinition[] = [
  {
    id: 'a',
    label: 'Parametro a',
    symbolLatex: 'a',
    unit: '',
    min: -5,
    max: 5,
    step: 0.1,
    defaultValue: 0,
  },
  {
    id: 'b',
    label: 'Parametro b',
    symbolLatex: 'b',
    unit: '',
    min: -5,
    max: 5,
    step: 0.1,
    defaultValue: 0.5,
  },
  {
    id: 'c',
    label: 'Parametro c',
    symbolLatex: 'c',
    unit: '',
    min: -5,
    max: 5,
    step: 0.1,
    defaultValue: -1,
  },
  {
    id: 'xPoint',
    label: 'Punto di tangenza',
    symbolLatex: 'x_0',
    unit: '',
    min: -5,
    max: 5,
    step: 0.1,
    defaultValue: 2,
  },
  {
    id: 'intervalStart',
    label: 'Estremo inferiore',
    symbolLatex: 'x_1',
    unit: '',
    min: -5,
    max: 5,
    step: 0.1,
    defaultValue: 0,
  },
  {
    id: 'intervalEnd',
    label: 'Estremo superiore',
    symbolLatex: 'x_2',
    unit: '',
    min: -5,
    max: 5,
    step: 0.1,
    defaultValue: 3,
  },
  {
    id: 'riemannCount',
    label: 'Suddivisioni Riemann',
    symbolLatex: 'n',
    unit: '',
    min: 1,
    max: 100,
    step: 1,
    defaultValue: 10,
  },
];

export const CALCULUS_PRESETS: readonly SimulationPreset<CalculusParams>[] = [
  {
    id: 'parabola-tangent',
    label: 'Parabola e retta tangente',
    description: 'Polinomiale di secondo grado (a = 0) con tangente in x₀ = 2.',
    params: {
      functionId: 'polynomial',
      a: 0,
      b: 0.5,
      c: -1,
      xPoint: 2,
      intervalStart: 0,
      intervalEnd: 3,
      riemannCount: 8,
      riemannMethod: 'midpoint',
    },
  },
  {
    id: 'cubic-extrema',
    label: 'Cubica: massimi, minimi e flesso',
    description: 'Studio di pendenza e area su una cubica simmetrica.',
    params: {
      functionId: 'polynomial',
      a: 0.25,
      b: 0,
      c: -1.5,
      xPoint: 1,
      intervalStart: -2,
      intervalEnd: 2,
      riemannCount: 12,
      riemannMethod: 'trapezoid',
    },
  },
  {
    id: 'sine-net-area',
    label: 'Sinusoide: area netta su [0, π]',
    description: 'Integrale definito esatto di 2·sin(x) sull’intervallo [0, π].',
    params: {
      functionId: 'trig',
      a: 2,
      b: 1,
      c: 0,
      xPoint: 0.5,
      intervalStart: 0,
      intervalEnd: Math.PI,
      riemannCount: 12,
      riemannMethod: 'midpoint',
    },
  },
  {
    id: 'rational-arctan',
    label: 'Campana razionale e arctan',
    description: 'Curva a campana 2/(1+x²) con primitiva espressa tramite arctan.',
    params: {
      functionId: 'rational',
      a: 2,
      b: 1,
      c: 0,
      xPoint: 1,
      intervalStart: -1,
      intervalEnd: 1,
      riemannCount: 10,
      riemannMethod: 'trapezoid',
    },
  },
];
