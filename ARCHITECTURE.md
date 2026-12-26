# NablaBoard — Architettura (Wave 0)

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
│   └── brand.ts                  # Costanti brand centralizzate (nome, firma, simbolo ∇, chiavi storage)
├── engine/
│   ├── index.ts                  # Logica matematica/fisica pura in TypeScript
│   └── index.test.ts             # Test unitari del motore
├── components/
│   ├── layout/
│   │   ├── AppShell.tsx          # Layout principale + Modalità Lavagna (fullscreen)
│   │   ├── Sidebar.tsx           # Barra laterale collassabile con moduli e footer "by Nabladex"
│   │   └── TopBar.tsx            # Logo ∇, toggle dual-theme, pulsante Modalità Lavagna
│   ├── controls/
│   │   ├── index.ts
│   │   └── ControlsPanelPlaceholder.tsx  # Placeholder per slider e controlli riutilizzabili
│   ├── canvas/
│   │   ├── index.ts
│   │   └── CanvasStagePlaceholder.tsx    # Placeholder area Canvas 2D + card formula KaTeX
│   └── common/
│       ├── MathFormula.tsx       # Wrapper KaTeX inline/display con fallback sicuro
│       └── MathFormula.test.tsx  # Test rendering KaTeX ed error boundary
├── simulations/
│   └── registry.ts               # Metadati dei moduli (Moto Parabolico, Oscillatore, Derivate/Integrali)
├── store/
│   ├── useAppStore.ts            # Store Zustand (theme, activeSimulation, isFullscreen, isSidebarOpen)
│   └── useAppStore.test.ts       # Test stato e persistenza tema
├── utils/
│   └── index.ts                  # Placeholder utility export PDF/LaTeX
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

## Design system (dual theme)

- **`paper` (Carta Millimetrata — light)**: griglia fine tecnica su sfondo chiaro, testo grafite scuro, accenti blu tecnico e rosso corallo.
- **`chalkboard` (Lavagna — dark)**: sfondo ardesia `#161e1c`, testo gesso caldo, accenti giallo gesso e ciano pastello.
- Il tema viene applicato tramite l'attributo `data-theme` su `<html>` e sincronizzato preventivamente in `index.html` per evitare flash visivi (FOUC).
