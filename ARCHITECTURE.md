# NablaBoard — Architettura

**NablaBoard** — *Laboratorio Interattivo di Fisica e Matematica* (`by Nabladex`, simbolo `∇`).

Web app statica client-side senza backend né database, progettata per visualizzazioni interattive di fisica e matematica con supporto dual-theme (**Carta Millimetrata** e **Lavagna**).

## Stack tecnologico

- **UI & Build**: React 19 + TypeScript (`strict`) + Vite
- **Styling**: Tailwind CSS v4 + CSS custom properties (`[data-theme="paper" | "chalkboard"]`)
- **Stato applicativo**: Zustand (persistenza tema in `localStorage`)
- **Rendering matematico**: KaTeX (`katex`, `@types/katex`)
- **Icone**: `lucide-react`
- **Testing**: Vitest + jsdom + Testing Library

## Struttura cartelle

```text
src/
├── config/
│   └── brand.ts                  # Costanti brand centralizzate, chiavi storage e link risorse opzionali
├── engine/
│   ├── index.ts                  # Export aggregato del motore
│   ├── types.ts                  # Tipi condivisi
│   ├── integrators.ts            # Integratori numerici puri
│   ├── projectile.ts             # Moto parabolico
│   ├── oscillator.ts             # Oscillatore armonico smorzato
│   ├── calculus.ts               # Derivate, retta tangente e somme di Riemann
│   └── *.test.ts                 # Test unitari del motore
├── components/
│   ├── layout/
│   │   ├── AppShell.tsx          # Layout principale, Modalità Lavagna e lazy loading con Suspense
│   │   ├── Sidebar.tsx           # Barra laterale collassabile, link risorse opzionali e footer "by Nabladex"
│   │   └── TopBar.tsx            # Logo ∇, toggle dual-theme, pulsante Modalità Lavagna
│   ├── controls/
│   │   ├── ParameterSlider.tsx   # Slider parametrico riutilizzabile
│   │   ├── PlaybackBar.tsx       # Controlli riproduzione/velocità animazione
│   │   └── ControlsPanelPlaceholder.tsx
│   ├── canvas/
│   │   ├── ProjectileCanvas.tsx  # Canvas 2D moto parabolico
│   │   ├── OscillatorCanvas.tsx  # Canvas 2D sistema massa-molla e ritratto di fase
│   │   ├── EnergyBarPanel.tsx    # Barre energetiche oscillatore
│   │   ├── CalculusCanvas.tsx    # Canvas 2D derivate e integrali di Riemann
│   │   ├── viewport.ts           # Trasformazioni coordinate mondo/schermo
│   │   └── CanvasStagePlaceholder.tsx
│   └── common/
│       ├── MathFormula.tsx       # Wrapper KaTeX inline/display con fallback sicuro
│       └── WorksheetExportModal.tsx  # Modale esportazione verifiche PDF/LaTeX
├── simulations/
│   ├── registry.ts               # Metadati dei moduli (Moto Parabolico, Oscillatore, Derivate/Integrali)
│   ├── projectile/ProjectileSimulation.tsx
│   ├── oscillator/OscillatorSimulation.tsx
│   └── calculus/CalculusSimulation.tsx
├── store/
│   ├── useAppStore.ts            # Store Zustand (theme, activeSimulation, isFullscreen, isSidebarOpen)
│   └── useAppStore.test.ts       # Test stato e persistenza tema
├── utils/
│   ├── index.ts
│   └── worksheetExport.ts        # Generazione schede/verifiche in HTML stampabile (PDF) e LaTeX
├── test/
│   └── setup.ts                  # Setup matcher jest-dom per Vitest
├── App.tsx
├── index.css                     # Token dual-theme e pattern griglia millimetrata / lavagna
└── main.tsx                      # Entry point (importa katex/dist/katex.min.css e index.css)
```

## Regola di separazione `src/engine/`

Tutta la logica matematica, numerica e fisica vive esclusivamente in `src/engine/`.

- **Obbligatorio**: TypeScript puro, funzioni deterministiche e facilmente testabili in isolamento.
- **Vietato**: import da `react`, `react-dom`, `zustand`, `katex`, o dipendenze da DOM / `window` / `localStorage`.

I componenti React in `src/components/` e lo store in `src/store/` consumano i calcoli di `src/engine/` senza duplicare formule.

## Code-splitting e build

- In `src/components/layout/AppShell.tsx`, i moduli `ProjectileSimulation`, `OscillatorSimulation` e `CalculusSimulation` sono caricati tramite `React.lazy` all'interno di un `<Suspense>` con fallback minimale coerente con entrambi i temi.
- In `vite.config.ts`, `base` legge `process.env.VITE_BASE_PATH ?? '/'` (supportando sia `/` su Vercel/Cloudflare Pages sia `/nablaboard/` su GitHub Pages) e `build.rollupOptions.output.manualChunks` separa i chunk vendor `react`, `katex` e `lucide` dal codice applicativo.

## Esportazione verifiche (`src/utils/worksheetExport.ts`)

`worksheetExport.ts` genera a partire dallo stato corrente delle simulazioni:
- un documento HTML pronto per la stampa / salvataggio PDF dal browser;
- un file sorgente LaTeX (`.tex`) scaricabile o copiabile.

## Design system (dual theme)

- **`paper` (Carta Millimetrata — light)**: griglia fine tecnica su sfondo chiaro, testo grafite scuro, accenti blu tecnico e rosso corallo.
- **`chalkboard` (Lavagna — dark)**: sfondo ardesia `#161e1c`, testo gesso caldo, accenti giallo gesso e ciano pastello.
- Il tema viene applicato tramite l'attributo `data-theme` su `<html>` e sincronizzato preventivamente in `index.html` per evitare flash visivi (FOUC).
