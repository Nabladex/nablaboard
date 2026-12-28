import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { Activity, ExternalLink, Sigma, Waves, X } from 'lucide-react';
import { BRAND } from '../../config/brand';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { SIMULATIONS, type SimulationId } from '../../simulations/registry';
import { useAppStore } from '../../store/useAppStore';

function getModuleIcon(id: SimulationId) {
  switch (id) {
    case 'projectile-motion':
      return Activity;
    case 'harmonic-oscillator':
      return Waves;
    case 'calculus':
      return Sigma;
  }
}

export interface SidebarProps {
  menuButtonRef?: RefObject<HTMLButtonElement | null>;
}

export function Sidebar({ menuButtonRef }: SidebarProps) {
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const activeSimulation = useAppStore((state) => state.activeSimulation);
  const setActiveSimulation = useAppStore((state) => state.setActiveSimulation);
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen);

  const isMobile = useIsMobileViewport();
  const prevIsMobileRef = useRef(isMobile);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const isMobileModalOpen = isSidebarOpen && isMobile;

  const handleClose = useCallback(() => {
    setSidebarOpen(false);
  }, [setSidebarOpen]);

  useEffect(() => {
    const wasMobile = prevIsMobileRef.current;
    prevIsMobileRef.current = isMobile;
    if (!wasMobile && isMobile && isSidebarOpen) {
      setSidebarOpen(false);
    }
  }, [isMobile, isSidebarOpen, setSidebarOpen]);

  useModalFocusTrap(
    isMobileModalOpen,
    sidebarRef,
    closeButtonRef,
    handleClose,
    menuButtonRef,
  );

  if (!isSidebarOpen) {
    return null;
  }

  const resourceLinks = [
    BRAND.links.lessonsUrl
      ? { label: 'Lezioni private', href: BRAND.links.lessonsUrl }
      : null,
    BRAND.links.worksheetsPackUrl
      ? { label: 'Pacchetti verifiche', href: BRAND.links.worksheetsPackUrl }
      : null,
    BRAND.links.portfolioUrl
      ? { label: 'Portfolio', href: BRAND.links.portfolioUrl }
      : null,
  ].filter((item): item is { label: string; href: string } => item !== null);

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-black/40 lg:hidden"
        onClick={handleClose}
        aria-hidden="true"
        data-modal-backdrop="true"
      />
      <aside
        id="nb-sidebar"
        ref={sidebarRef}
        role={isMobileModalOpen ? 'dialog' : undefined}
        aria-modal={isMobileModalOpen ? 'true' : undefined}
        aria-label={isMobileModalOpen ? 'Menu di navigazione' : 'Moduli di simulazione'}
        tabIndex={isMobileModalOpen ? -1 : undefined}
        className="nb-theme-transition absolute inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col justify-between min-h-0 overflow-y-auto border-r shadow-xl outline-none lg:static lg:z-auto lg:shadow-none"
        style={{
          backgroundColor: 'var(--nb-surface)',
          borderColor: 'var(--nb-border)',
        }}
      >
      <div className="shrink-0 p-3">
        <div className="mb-2 flex items-center justify-between px-2">
          <p
            className="text-[10px] font-semibold tracking-widest uppercase"
            style={{ color: 'var(--nb-text-muted)' }}
          >
            Moduli
          </p>
          {isMobileModalOpen ? (
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              aria-label="Chiudi menu di navigazione"
              className="nb-theme-transition inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 lg:hidden"
              style={{
                borderColor: 'var(--nb-border)',
                backgroundColor: 'var(--nb-surface-muted)',
                color: 'var(--nb-text)',
                outlineColor: 'var(--nb-accent)',
              }}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <nav className="flex flex-col gap-1.5" aria-label="Elenco moduli">
          {SIMULATIONS.map((sim) => {
            const Icon = getModuleIcon(sim.id);
            const isActive = sim.id === activeSimulation;
            const isComingSoon = sim.status === 'coming-soon';

            return (
              <button
                key={sim.id}
                type="button"
                disabled={isComingSoon}
                onClick={() => {
                  if (!isComingSoon) {
                    setActiveSimulation(sim.id);
                    if (isMobile) {
                      setSidebarOpen(false);
                    }
                  }
                }}
                aria-current={isActive ? 'page' : undefined}
                className="nb-theme-transition group flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-70"
                style={{
                  borderColor: isActive ? 'var(--nb-accent)' : 'transparent',
                  backgroundColor: isActive ? 'var(--nb-accent-soft)' : 'transparent',
                  color: 'var(--nb-text)',
                }}
              >
                <Icon
                  className="mt-0.5 h-4 w-4 shrink-0"
                  style={{
                    color: isActive ? 'var(--nb-accent)' : 'var(--nb-text-muted)',
                  }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold">{sim.title}</span>
                    {sim.badge ? (
                      <span
                        className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: 'var(--nb-badge-bg)',
                          color: 'var(--nb-badge-text)',
                        }}
                      >
                        {sim.badge}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className="mt-0.5 line-clamp-1 text-[11px]"
                    style={{ color: 'var(--nb-text-muted)' }}
                  >
                    {sim.category}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      <div
        className="shrink-0 border-t"
        style={{
          borderColor: 'var(--nb-border)',
        }}
      >
        {resourceLinks.length > 0 ? (
          <div
            className="flex flex-col gap-1 border-b px-3 py-2.5"
            style={{ borderColor: 'var(--nb-border)' }}
          >
            <p
              className="px-1 text-[10px] font-semibold tracking-widest uppercase"
              style={{ color: 'var(--nb-text-muted)' }}
            >
              Risorse
            </p>
            {resourceLinks.map((item) => (
              <a
                key={item.label}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="nb-theme-transition flex items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-medium hover:opacity-80"
                style={{ color: 'var(--nb-text-muted)' }}
              >
                <span>{item.label}</span>
                <ExternalLink className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
              </a>
            ))}
          </div>
        ) : null}

        <footer
          className="flex items-center justify-between px-4 py-3 text-[11px]"
          style={{
            color: 'var(--nb-text-muted)',
          }}
        >
          {BRAND.links.repositoryUrl ? (
            <a
              href={BRAND.links.repositoryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nb-theme-transition inline-flex items-center gap-1 font-medium tracking-wide hover:opacity-80"
            >
              <span>{BRAND.signature}</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
            </a>
          ) : (
            <span className="font-medium tracking-wide">{BRAND.signature}</span>
          )}
          <span className="font-mono text-[10px]">
            {BRAND.symbol} v{BRAND.version}
          </span>
        </footer>
      </div>
    </aside>
    </>
  );
}
