import { Activity, Sigma, Waves } from 'lucide-react';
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

  if (!isSidebarOpen) {
    return null;
  }

  return (
    <aside
      aria-label="Moduli di simulazione"
      className="nb-theme-transition flex w-64 shrink-0 flex-col justify-between border-r"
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

      <footer
        className="flex items-center justify-between border-t px-4 py-3 text-[11px]"
        style={{
          borderColor: 'var(--nb-border)',
          color: 'var(--nb-text-muted)',
        }}
      >
        <span className="font-medium tracking-wide">{BRAND.signature}</span>
        <span className="font-mono text-[10px] opacity-80">
          {BRAND.symbol} v{BRAND.version}
        </span>
      </footer>
    </aside>
  );
}
