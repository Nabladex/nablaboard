import { describe, expect, it } from 'vitest';
import { PROJECTILE_PARAMETER_DEFS } from '../engine/projectile';
import {
  PROJECTILE_STATIC_FORMULAS,
  STATIC_MATH_MANIFEST,
  getStaticMathKey,
} from './staticMathManifest';
import {
  RESOLVED_VIRTUAL_STATIC_MATHML_ID,
  VIRTUAL_STATIC_MATHML_ID,
  buildStaticMathmlMap,
  staticMathmlPlugin,
} from './staticMathPlugin';

describe('staticMathmlPlugin & manifest', () => {
  it('covers every ProjectileSimulation parameter symbol in the static manifest', () => {
    const manifestKeys = new Set(
      STATIC_MATH_MANIFEST.map((entry) => getStaticMathKey(entry.formula, entry.display)),
    );

    for (const def of PROJECTILE_PARAMETER_DEFS) {
      expect(manifestKeys.has(getStaticMathKey(def.symbolLatex, false))).toBe(true);
    }
    expect(PROJECTILE_STATIC_FORMULAS).toHaveLength(11);
  });

  it('resolves and loads the virtual:static-mathml module with pre-rendered MathML', () => {
    const plugin = staticMathmlPlugin();
    const resolveId = plugin.resolveId as (id: string) => string | null;
    const load = plugin.load as (id: string) => string | null;

    expect(resolveId(VIRTUAL_STATIC_MATHML_ID)).toBe(RESOLVED_VIRTUAL_STATIC_MATHML_ID);
    expect(resolveId('virtual:other')).toBeNull();
    expect(load('virtual:other')).toBeNull();

    const code = load(RESOLVED_VIRTUAL_STATIC_MATHML_ID);
    expect(code).not.toBeNull();
    expect(code).toContain('export const STATIC_MATHML_MAP = ');
    expect(code).toContain('http://www.w3.org/1998/Math/MathML');
    expect(code).toContain('application/x-tex');

    const map = buildStaticMathmlMap();
    expect(Object.keys(map)).toHaveLength(11);
    for (const entry of PROJECTILE_STATIC_FORMULAS) {
      const markup = map[getStaticMathKey(entry.formula, entry.display)];
      expect(markup).toContain('<math xmlns="http://www.w3.org/1998/Math/MathML">');
      expect(markup).toContain(`<annotation encoding="application/x-tex">${entry.formula}</annotation>`);
    }

    const rawBytes = new TextEncoder().encode(JSON.stringify(map)).byteLength;
    expect(rawBytes).toBeLessThan(5000);
  });

  it('throws immediately on invalid LaTeX when loading the virtual module', () => {
    const plugin = staticMathmlPlugin([{ formula: '\\frac{1}{', display: false }]);
    const load = plugin.load as (id: string) => string | null;

    expect(() => load(RESOLVED_VIRTUAL_STATIC_MATHML_ID)).toThrow();
  });
});
