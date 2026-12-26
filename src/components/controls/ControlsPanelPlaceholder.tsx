import { SlidersHorizontal } from 'lucide-react';
import { MathFormula } from '../common/MathFormula';

interface PlaceholderParam {
  symbol: string;
  label: string;
  valueLabel: string;
  percent: number;
}

const PLACEHOLDER_PARAMS: readonly PlaceholderParam[] = [
  { symbol: 'v_0', label: 'Velocità iniziale', valueLabel: '24.0 m/s', percent: 48 },
  { symbol: '\\theta', label: 'Angolo di lancio', valueLabel: '45°', percent: 50 },
  { symbol: 'g', label: 'Gravità', valueLabel: '9.81 m/s²', percent: 36 },
];

export function ControlsPanelPlaceholder() {
  return (
    <aside
      aria-label="Pannello controlli simulazione"
      className="nb-theme-transition flex w-full shrink-0 flex-col border-t lg:w-76 lg:border-t-0 lg:border-l"
      style={{
        backgroundColor: 'var(--nb-surface)',
        borderColor: 'var(--nb-border)',
      }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: 'var(--nb-border)' }}
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal
            className="h-4 w-4"
            style={{ color: 'var(--nb-accent)' }}
            aria-hidden="true"
          />
          <h2 className="text-xs font-semibold tracking-wider uppercase">Controlli</h2>
        </div>
        <span
          className="rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase"
          style={{
            backgroundColor: 'var(--nb-badge-bg)',
            color: 'var(--nb-badge-text)',
          }}
        >
          Wave 0
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-5 p-4">
        <p className="text-xs leading-relaxed" style={{ color: 'var(--nb-text-muted)' }}>
          Area predisposta per slider e parametri interattivi riutilizzabili. I controlli attivi
          verranno collegati al motore <code className="font-mono">src/engine/</code> nelle wave
          successive.
        </p>

        <div className="flex flex-col gap-4">
          {PLACEHOLDER_PARAMS.map((param) => (
            <div
              key={param.symbol}
              className="rounded-lg border p-3 opacity-80"
              style={{
                borderColor: 'var(--nb-border)',
                backgroundColor: 'var(--nb-surface-muted)',
              }}
            >
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium">
                  <MathFormula formula={param.symbol} />
                  <span style={{ color: 'var(--nb-text-muted)' }}>{param.label}</span>
                </span>
                <span className="font-mono text-[11px]" style={{ color: 'var(--nb-accent)' }}>
                  {param.valueLabel}
                </span>
              </div>
              <div
                className="relative h-1.5 w-full rounded-full"
                style={{ backgroundColor: 'var(--nb-border)' }}
                aria-hidden="true"
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${param.percent}%`,
                    backgroundColor: 'var(--nb-accent)',
                  }}
                />
                <div
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                  style={{
                    left: `${param.percent}%`,
                    backgroundColor: 'var(--nb-surface)',
                    borderColor: 'var(--nb-accent)',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
