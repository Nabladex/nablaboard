export interface StaticMathEntry {
  readonly formula: string;
  readonly display: boolean;
}

/**
 * Builds the lookup key used by both the build-time Vite virtual module
 * and runtime `MathFormula` synchronous MathML lookup.
 */
export function getStaticMathKey(formula: string, display: boolean): string {
  return `${display ? 'display' : 'inline'}:${formula}`;
}

/**
 * All 11 static LaTeX formulas rendered on the default landing route
 * (`ProjectileSimulation`):
 * - 5 parameter symbols (`src/engine/projectile.ts`)
 * - 4 metric card symbols (`src/simulations/projectile/ProjectileSimulation.tsx`)
 * - 2 kinematic / drag equation boxes (`src/simulations/projectile/ProjectileSimulation.tsx`)
 */
export const PROJECTILE_STATIC_FORMULAS: readonly StaticMathEntry[] = [
  // Parameter slider symbols
  { formula: 'v_0', display: false },
  { formula: '\\theta', display: false },
  { formula: 'y_0', display: false },
  { formula: 'g', display: false },
  { formula: 'k = \\frac{c}{m}', display: false },

  // Metric card symbols
  { formula: 'R', display: false },
  { formula: 'H_{\\max}', display: false },
  { formula: 'T', display: false },
  { formula: 'v_f', display: false },

  // Equation boxes
  {
    formula:
      'x(t) = v_0 \\cos(\\theta)\\,t,\\quad y(t) = y_0 + v_0 \\sin(\\theta)\\,t - \\tfrac{1}{2}gt^2',
    display: false,
  },
  {
    formula: '\\vec{a}_{\\text{drag}} = -k\\,|\\vec{v}|\\,\\vec{v},\\quad k = \\frac{c}{m}',
    display: false,
  },
] as const;

export const STATIC_MATH_MANIFEST: readonly StaticMathEntry[] = PROJECTILE_STATIC_FORMULAS;
