export interface BrandLinks {
  /** Link opzionale alla pagina prenotazione lezioni private (es. 'https://...') */
  lessonsUrl?: string;
  /** Link opzionale ai pacchetti di verifiche ed eserciziari (es. 'https://...') */
  worksheetsPackUrl?: string;
  /** Link opzionale al portfolio personale o sito autore (es. 'https://...') */
  portfolioUrl?: string;
  /** Link opzionale alla repository sorgente su GitHub */
  repositoryUrl?: string;
}

const BRAND_LINKS: BrandLinks = {
  lessonsUrl: undefined,
  worksheetsPackUrl: undefined,
  portfolioUrl: undefined,
  repositoryUrl: 'https://github.com/Nabladex/nablaboard',
};

export const BRAND = {
  name: 'NablaBoard',
  subtitle: 'Laboratorio Interattivo di Fisica e Matematica',
  signature: 'by Nabladex',
  symbol: '∇',
  pageTitle: 'NablaBoard — Fisica e Matematica Interattiva',
  version: '0.1.0',
  nablaSvgPath: 'M5 6.5H19L12 19L5 6.5Z',
  storageKeys: {
    theme: 'nablaboard-theme',
  },
  links: BRAND_LINKS,
} as const;
