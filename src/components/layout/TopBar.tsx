import type { RefObject } from 'react';
import { Grid3X3, Maximize2, Minimize2, PanelLeft, Presentation } from 'lucide-react';
import { BRAND } from '../../config/brand';
import { useAppStore } from '../../store/useAppStore';

export interface TopBarProps {
  menuButtonRef?: RefObject<HTMLButtonElement | null>;
  fullscreenButtonRef?: RefObject<HTMLButtonElement | null>;
}

export function TopBar({ menuButtonRef, fullscreenButtonRef }: TopBarProps) {
  const theme = useAppStore((state) => state.theme);
  const toggleTheme = useAppStore((state) => state.toggleTheme);
  const isFullscreen = useAppStore((state) => state.isFullscreen);
  const toggleFullscreen = useAppStore((state) => state.toggleFullscreen);
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);

  const isChalkboard = theme === 'chalkboard';

  return (
    <header
      className="nb-theme-transition flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3 sm:px-4"
      style={{
        backgroundColor: 'var(--nb-surface)',
        borderColor: 'var(--nb-border)',
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={toggleSidebar}
          aria-expanded={isSidebarOpen}
          aria-controls="nb-sidebar"
          aria-label={isSidebarOpen ? 'Chiudi barra laterale' : 'Apri barra laterale'}
          className="nb-theme-transition inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            borderColor: 'var(--nb-control-border)',
            backgroundColor: 'var(--nb-surface-muted)',
            color: 'var(--nb-text)',
            outlineColor: 'var(--nb-accent)',
          }}
        >
          <PanelLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
            style={{
              backgroundColor: 'var(--nb-accent-soft)',
              borderColor: 'var(--nb-border)',
              color: 'var(--nb-accent)',
            }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
              <path
                d={BRAND.nablaSvgPath}
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="min-w-0 leading-tight">
            <div className="flex items-baseline gap-2">
              <span className="truncate text-sm font-bold tracking-tight sm:text-base">
                {BRAND.name}
              </span>
              <span
                className="hidden truncate text-xs md:inline"
                style={{ color: 'var(--nb-text-muted)' }}
              >
                {BRAND.subtitle}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          aria-pressed={isChalkboard}
          aria-label={
            isChalkboard
              ? 'Lavagna, passa al tema Carta Millimetrata'
              : 'Carta Millimetrata, passa al tema Lavagna'
          }
          className="nb-theme-transition inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-xs font-medium hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-3"
          style={{
            borderColor: 'var(--nb-control-border)',
            backgroundColor: 'var(--nb-surface-muted)',
            color: 'var(--nb-text)',
            outlineColor: 'var(--nb-accent)',
          }}
        >
          {isChalkboard ? (
            <>
              <Presentation
                className="h-3.5 w-3.5"
                style={{ color: 'var(--nb-accent)' }}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Lavagna</span>
            </>
          ) : (
            <>
              <Grid3X3
                className="h-3.5 w-3.5"
                style={{ color: 'var(--nb-accent)' }}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Carta Millimetrata</span>
            </>
          )}
        </button>

        <button
          ref={fullscreenButtonRef}
          type="button"
          onClick={toggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={
            isFullscreen ? 'Esci da Modalità Lavagna' : 'Attiva Modalità Lavagna'
          }
          className="nb-theme-transition inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-xs font-semibold hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-3"
          style={{
            borderColor: 'var(--nb-accent)',
            backgroundColor: 'var(--nb-accent-soft)',
            color: 'var(--nb-accent)',
            outlineColor: 'var(--nb-accent)',
          }}
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Modalità Lavagna</span>
        </button>
      </div>
    </header>
  );
}
