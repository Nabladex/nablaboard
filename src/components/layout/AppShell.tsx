import { useEffect } from 'react';
import { Grid3X3, Minimize2, Presentation } from 'lucide-react';
import { CalculusSimulation } from '../../simulations/calculus/CalculusSimulation';
import { OscillatorSimulation } from '../../simulations/oscillator/OscillatorSimulation';
import { ProjectileSimulation } from '../../simulations/projectile/ProjectileSimulation';
import { applyThemeToDocument, useAppStore } from '../../store/useAppStore';
import { CanvasStagePlaceholder } from '../canvas';
import { ControlsPanelPlaceholder } from '../controls';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const theme = useAppStore((state) => state.theme);
  const toggleTheme = useAppStore((state) => state.toggleTheme);
  const activeSimulation = useAppStore((state) => state.activeSimulation);
  const isFullscreen = useAppStore((state) => state.isFullscreen);
  const setFullscreen = useAppStore((state) => state.setFullscreen);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    if (!isFullscreen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFullscreen(false);
      }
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
      {!isFullscreen ? <TopBar /> : null}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!isFullscreen ? <Sidebar /> : null}

        <main className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
          {activeSimulation === 'projectile-motion' ? (
            <ProjectileSimulation />
          ) : activeSimulation === 'harmonic-oscillator' ? (
            <OscillatorSimulation />
          ) : activeSimulation === 'calculus' ? (
            <CalculusSimulation />
          ) : (
            <>
              <CanvasStagePlaceholder />
              {!isFullscreen ? <ControlsPanelPlaceholder /> : null}
            </>
          )}
        </main>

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
                  ? 'Passa al tema Carta Millimetrata'
                  : 'Passa al tema Lavagna'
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
      </div>
    </div>
  );
}
