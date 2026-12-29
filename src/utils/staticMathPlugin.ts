import katex from 'katex';
import type { Plugin } from 'vite';
import {
  STATIC_MATH_MANIFEST,
  getStaticMathKey,
  type StaticMathEntry,
} from './staticMathManifest';

export const VIRTUAL_STATIC_MATHML_ID = 'virtual:static-mathml';
export const RESOLVED_VIRTUAL_STATIC_MATHML_ID = `\0${VIRTUAL_STATIC_MATHML_ID}`;

const MATH_ELEMENT_RE = /<math\b[\s\S]*<\/math>/;

/**
 * Renders the provided static LaTeX manifest into a lookup map of native MathML
 * strings using KaTeX at build time (`throwOnError: true` fails the build on
 * invalid LaTeX).
 */
export function buildStaticMathmlMap(
  entries: readonly StaticMathEntry[] = STATIC_MATH_MANIFEST,
): Record<string, string> {
  const map: Record<string, string> = {};

  for (const entry of entries) {
    const key = getStaticMathKey(entry.formula, entry.display);
    const rendered = katex.renderToString(entry.formula, {
      output: 'mathml',
      displayMode: entry.display,
      throwOnError: true,
      strict: false,
    });
    const mathMatch = rendered.match(MATH_ELEMENT_RE);
    map[key] = mathMatch ? mathMatch[0] : rendered;
  }

  return map;
}

/**
 * Vite/Vitest plugin exposing `virtual:static-mathml` containing pre-rendered
 * native MathML markup for static formulas so the landing route renders math
 * immediately without loading KaTeX JS, CSS, or fonts.
 */
export function staticMathmlPlugin(
  entries: readonly StaticMathEntry[] = STATIC_MATH_MANIFEST,
): Plugin {
  return {
    name: 'static-mathml',
    resolveId(id) {
      if (id === VIRTUAL_STATIC_MATHML_ID) {
        return RESOLVED_VIRTUAL_STATIC_MATHML_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_STATIC_MATHML_ID) {
        return null;
      }

      const renderedMap = buildStaticMathmlMap(entries);
      const serialized = JSON.stringify(renderedMap);
      return `export const STATIC_MATHML_MAP = ${serialized};\nexport default STATIC_MATHML_MAP;\n`;
    },
  };
}
