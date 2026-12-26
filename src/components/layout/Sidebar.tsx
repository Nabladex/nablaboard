import { Activity, ExternalLink, Sigma, Waves } from 'lucide-react';
import { BRAND } from '../../config/brand';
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

export function Sidebar() {
  const isSidebarOpen = useAppStore((state) => state.isSidebarOpen);
  const activeSimulation = useAppStore((state) => state.activeSimulation);
  const setActiveSimulation = useAppStore((state) => state.setActiveSimulation);
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen);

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
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />
      <aside
        aria-label="Moduli di simulazione"
        className="nb-theme-transition absolute inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col justify-between border-r shadow-xl lg:static lg:z-auto lg:shadow-none"
        style={{
          backgroundColor: 'var(--nb-surface)',
          borderColor: 'var(--nb-border)',
        }}
      >
      <div className="p-3">
        <p
          className="mb-2 px-2 text-[10px] font-semibold tracking-widest uppercase"
          style={{ color: 'var(--nb-text-muted)' }}
        >
          Moduli
        </p>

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
                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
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
        className="border-t"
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
          <span className="font-mono text-[10px] opacity-80">
            {BRAND.symbol} v{BRAND.version}
          </span>
        </footer>
      </div>
    </aside>
    </>
  );
}
