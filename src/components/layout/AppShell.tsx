import { Suspense, lazy, useEffect, useRef } from 'react';
import { Grid3X3, Minimize2, Presentation } from 'lucide-react';
import { getIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { ProjectileSimulation } from '../../simulations/projectile/ProjectileSimulation';
import { applyThemeToDocument, useAppStore } from '../../store/useAppStore';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

const OscillatorSimulation = lazy(() =>
  import('../../simulations/oscillator/OscillatorSimulation').then((module) => ({
    default: module.OscillatorSimulation,
  })),
);

const CalculusSimulation = lazy(() =>
  import('../../simulations/calculus/CalculusSimulation').then((module) => ({
    default: module.CalculusSimulation,
  })),
);

function SimulationFallback() {
  return (
    <div
      className="bg-board-surface flex min-h-0 flex-1 items-center justify-center p-6"
      role="status"
      aria-live="polite"
    >
      <div
        className="nb-theme-transition flex items-center gap-3 rounded-xl border px-4 py-3 text-xs font-medium"
        style={{
          backgroundColor: 'var(--nb-surface)',
          borderColor: 'var(--nb-border)',
          color: 'var(--nb-text-muted)',
          boxShadow: 'var(--nb-shadow)',
        }}
      >
        <span
          className="h-2 w-2 animate-pulse rounded-full"
          style={{ backgroundColor: 'var(--nb-accent)' }}
          aria-hidden="true"
        />
        <span>Caricamento simulazione…</span>
      </div>
    </div>
  );
}

export function AppShell() {
  const theme = useAppStore((state) => state.theme);
  const toggleTheme = useAppStore((state) => state.toggleTheme);
  const activeSimulation = useAppStore((state) => state.activeSimulation);
  const isFullscreen = useAppStore((state) => state.isFullscreen);
  const setFullscreen = useAppStore((state) => state.setFullscreen);
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const fullscreenButtonRef = useRef<HTMLButtonElement | null>(null);
  const exitFullscreenButtonRef = useRef<HTMLButtonElement | null>(null);
  const prevIsFullscreenRef = useRef(isFullscreen);

  useEffect(() => {
    if (getIsMobileViewport()) {
      setSidebarOpen(false);
    }
  }, [setSidebarOpen]);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    const wasFullscreen = prevIsFullscreenRef.current;
    prevIsFullscreenRef.current = isFullscreen;
    if (wasFullscreen === isFullscreen) {
      return;
    }

    if (isFullscreen) {
      exitFullscreenButtonRef.current?.focus();
    } else {
      fullscreenButtonRef.current?.focus();
    }
  }, [isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return;
      }
      if (
        typeof globalThis.document !== 'undefined' &&
        globalThis.document.querySelector('[role="dialog"][aria-modal="true"]') !== null
      ) {
        return;
      }
      setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, setFullscreen]);

  const isChalkboard = theme === 'chalkboard';

  return (
    <div
      className="flex h-full flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--nb-bg)',
        color: 'var(--nb-text)',
      }}
    >
      {!isFullscreen ? (
        <TopBar
          menuButtonRef={menuButtonRef}
          fullscreenButtonRef={fullscreenButtonRef}
        />
      ) : null}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!isFullscreen ? <Sidebar menuButtonRef={menuButtonRef} /> : null}

        {isFullscreen ? (
          <div
            className="nb-theme-transition fixed top-4 right-4 z-50 flex items-center gap-1.5 rounded-full border p-1.5"
            style={{
              backgroundColor: 'var(--nb-surface)',
              borderColor: 'var(--nb-border)',
              boxShadow: 'var(--nb-shadow)',
            }}
            role="toolbar"
            aria-label="Controlli modalità lavagna"
          >
            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={isChalkboard}
              aria-label={
                isChalkboard
                  ? 'Lavagna, passa al tema Carta Millimetrata'
                  : 'Carta, passa al tema Lavagna'
              }
              className="nb-theme-transition inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium hover:opacity-85"
              style={{
                backgroundColor: 'var(--nb-surface-muted)',
                color: 'var(--nb-text)',
              }}
            >
              {isChalkboard ? (
                <Presentation
                  className="h-3.5 w-3.5"
                  style={{ color: 'var(--nb-accent)' }}
                  aria-hidden="true"
                />
              ) : (
                <Grid3X3
                  className="h-3.5 w-3.5"
                  style={{ color: 'var(--nb-accent)' }}
                  aria-hidden="true"
                />
              )}
              <span className="hidden sm:inline">
                {isChalkboard ? 'Lavagna' : 'Carta'}
              </span>
            </button>

            <button
              ref={exitFullscreenButtonRef}
              type="button"
              onClick={() => setFullscreen(false)}
              className="nb-theme-transition inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold hover:opacity-90"
              style={{
                backgroundColor: 'var(--nb-accent-soft)',
                color: 'var(--nb-accent)',
              }}
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Esci</span>
            </button>
          </div>
        ) : null}

        <main className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
          <Suspense fallback={<SimulationFallback />}>
            {activeSimulation === 'projectile-motion' ? (
              <ProjectileSimulation />
            ) : activeSimulation === 'harmonic-oscillator' ? (
              <OscillatorSimulation />
            ) : (
              <CalculusSimulation />
            )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
