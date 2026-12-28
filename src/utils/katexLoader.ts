import type { KatexOptions } from 'katex';

export interface KatexModule {
  renderToString(tex: string, options?: KatexOptions): string;
}

let cachedKatex: KatexModule | null = null;
let inFlightPromise: Promise<KatexModule> | null = null;

/**
 * Synchronously returns the cached KaTeX module if it has already been loaded.
 */
export function getLoadedKatex(): KatexModule | null {
  return cachedKatex;
}

/**
 * Lazily loads KaTeX JS and its stylesheet in parallel, deduplicating concurrent
 * requests and caching the resolved module for synchronous reads.
 */
export function loadKatex(): Promise<KatexModule> {
  if (cachedKatex) {
    return Promise.resolve(cachedKatex);
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = Promise.all([import('katex'), import('katex/dist/katex.min.css')])
    .then(([katexMod]) => {
      const resolved = (
        'default' in katexMod && katexMod.default ? katexMod.default : katexMod
      ) as KatexModule;
      cachedKatex = resolved;
      return resolved;
    })
    .catch((err) => {
      inFlightPromise = null;
      throw err;
    });

  return inFlightPromise;
}
