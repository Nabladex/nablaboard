# NablaBoard

**Laboratorio interattivo di fisica e matematica** — `by Nabladex` (`∇`).

Applicazione web statica client-side (senza backend né database) progettata per visualizzare e manipolare in tempo reale modelli di fisica e analisi matematica, con doppio tema **Carta Millimetrata** (chiaro) e **Lavagna** (scuro), **Modalità Lavagna** a schermo intero ed esportazione immediata di verifiche in **PDF** e **LaTeX**.

## Funzionalità principali

### 3 simulazioni interattive

1. **Moto Parabolico** (`Cinematica`)
   - Traiettoria di un corpo lanciato in campo gravitazionale uniforme.
   - Controllo di velocità iniziale, angolo, quota e gravità con confronto visivo e parametri cinematici calcolati in tempo reale.
2. **Oscillatore Armonico** (`Oscillazioni`)
   - Sistema massa-molla con smorzamento viscoso ($m\ddot{x} + c\dot{x} + kx = 0$).
   - Animazione sincronizzata, ritratto di fase e barre del bilancio energetico (cinetica, potenziale, totale/dissipata).
3. **Derivate e Integrali** (`Analisi`)
   - Retta tangente interattiva trascinabile sul grafico.
   - Somme di Riemann e visualizzazione dell'area sottesa con formule rese in KaTeX.

### Generatore PDF e LaTeX

Dalle simulazioni è possibile esportare una scheda/verifica pronta per la stampa o per la modifica tramite `src/utils/worksheetExport.ts`:
- **Vista PDF stampabile** generata lato client tramite finestra/stampa del browser.
- **Sorgente LaTeX (`.tex`)** pulito e copiabile o scaricabile per la personalizzazione didattica.

### Esperienza didattica

- **Doppio tema sincronizzato** (`paper` / `chalkboard`) con persistenza in `localStorage` e prevenzione del flash iniziale (FOUC).
- **Modalità Lavagna** fullscreen per proiezione in aula o condivisione schermo (uscita con `Esc`).
- **Code-splitting** dei moduli di simulazione tramite `React.lazy` + `Suspense` e separazione dei vendor (`react`, `katex`, `lucide`).

## Architettura

Tutta la logica numerica e fisica è isolata in `src/engine/` ed è scritta in TypeScript puro, senza dipendenze da React, Zustand, KaTeX o API del browser. La UI consuma esclusivamente le funzioni del motore.

```text
src/
├── config/brand.ts              # Identità brand, chiavi storage e link opzionali
├── engine/                      # Motore fisico/matematico puro (testabile in isolamento)
│   ├── integrators.ts           # Integratori numerici
│   ├── projectile.ts            # Moto parabolico
│   ├── oscillator.ts            # Oscillatore armonico smorzato
│   └── calculus.ts              # Derivate e somme di Riemann
├── simulations/                 # Moduli caricati on-demand via React.lazy
│   ├── registry.ts
│   ├── projectile/
│   ├── oscillator/
│   └── calculus/
├── components/
│   ├── layout/                  # AppShell (Suspense), Sidebar, TopBar
│   ├── canvas/                  # Canvas 2D e barre energetiche
│   ├── controls/                # Slider e barra di riproduzione
│   └── common/                  # MathFormula (KaTeX) e WorksheetExportModal
├── store/useAppStore.ts         # Stato Zustand (tema, modulo attivo, fullscreen)
└── utils/worksheetExport.ts     # Generazione schede PDF e LaTeX
```

Per ulteriori dettagli vedi [ARCHITECTURE.md](./ARCHITECTURE.md).

## Stack tecnologico

- **React 19** + **TypeScript** (`strict`) + **Vite**
- **Tailwind CSS v4** + CSS custom properties dual-theme
- **Zustand** per lo stato applicativo
- **KaTeX** per il rendering matematico
- **lucide-react** per le icone
- **Vitest** + **jsdom** + **Testing Library** per i test

## Comandi locali

```bash
# Installazione dipendenze
npm ci

# Avvio server di sviluppo
npm run dev

# Controllo dei tipi TypeScript
npm run typecheck

# Esecuzione suite di test
npm test

# Build di produzione (bundle ottimizzato con code-splitting)
npm run build

# Anteprima locale della build
npm run preview
```

## Deploy

La variabile d'ambiente `VITE_BASE_PATH` controlla il base path di Vite (default `/`).

- **GitHub Pages**: il workflow [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) esegue `typecheck`, `test` e `VITE_BASE_PATH=/nablaboard/ npm run build` su ogni push su `main`, pubblicando `dist/` tramite le action ufficiali di GitHub Pages. Assicurati che nelle impostazioni del repository (**Settings → Pages**) la sorgente sia impostata su **GitHub Actions**.
- **Vercel / Cloudflare Pages**: importa la repository senza configurazioni aggiuntive (`npm run build`, output `dist/`, `VITE_BASE_PATH=/`).

## Configurazione link risorse

In [`src/config/brand.ts`](./src/config/brand.ts) è presente l'oggetto `links` con campi opzionali (`lessonsUrl`, `worksheetsPackUrl`, `portfolioUrl`, `repositoryUrl`). I link nella sidebar compaiono automaticamente solo quando sono valorizzati.
