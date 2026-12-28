import { Zap } from 'lucide-react';
import type { OscillatorSample } from '../../engine/oscillator';
import { MathFormula } from '../common/MathFormula';

export interface EnergyBarPanelProps {
  currentSample?: OscillatorSample | null;
  kineticEnergy?: number;
  potentialEnergy?: number;
  dissipatedEnergy?: number;
  initialEnergy: number;
}

interface BarRowProps {
  label: string;
  symbolLatex: string;
  value: number;
  ratio: number;
  barColor: string;
  testId: string;
}

function EnergyRow({ label, symbolLatex, value, ratio, barColor, testId }: BarRowProps) {
  const safeRatio = Number.isFinite(ratio) ? ratio : 0;
  const clampedRatio = Math.min(1, Math.max(0, safeRatio));
  const clampedPct = clampedRatio * 100;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--nb-text)' }}>
          <MathFormula formula={symbolLatex} />
          <span style={{ color: 'var(--nb-text-muted)' }}>{label}</span>
        </span>
        <span className="font-mono font-semibold" style={{ color: 'var(--nb-text)' }} data-testid={testId}>
          {value.toFixed(2)} J{' '}
          <span className="font-normal" style={{ color: 'var(--nb-text-muted)' }}>
            ({clampedPct.toFixed(0)}%)
          </span>
        </span>
      </div>
      <div
        className="h-2.5 w-full overflow-hidden rounded-full border"
        style={{
          backgroundColor: 'var(--nb-surface-muted)',
          borderColor: 'var(--nb-control-border)',
        }}
        role="progressbar"
        aria-label={`Energia ${label}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clampedPct)}
      >
        <div
          className="h-full w-full origin-left will-change-transform"
          style={{
            transform: `scaleX(${clampedRatio})`,
            backgroundColor: barColor,
          }}
        />
      </div>
    </div>
  );
}

export function EnergyBarPanel({
  currentSample,
  kineticEnergy,
  potentialEnergy,
  dissipatedEnergy,
  initialEnergy,
}: EnergyBarPanelProps) {
  const resolvedKinetic = currentSample ? currentSample.kineticEnergy : (kineticEnergy ?? 0);
  const resolvedPotential = currentSample ? currentSample.potentialEnergy : (potentialEnergy ?? 0);
  const resolvedDissipated = currentSample
    ? currentSample.dissipatedEnergy
    : (dissipatedEnergy ?? 0);

  const denom = initialEnergy > 1e-9 ? initialEnergy : 1;
  const ekRatio = initialEnergy > 1e-9 ? resolvedKinetic / denom : 0;
  const epRatio = initialEnergy > 1e-9 ? resolvedPotential / denom : 0;
  const edissRatio = initialEnergy > 1e-9 ? resolvedDissipated / denom : 0;

  return (
    <section
      aria-label="Bilancio energetico istantaneo"
      className="nb-theme-transition rounded-2xl border px-4 py-3"
      style={{
        backgroundColor: 'var(--nb-surface)',
        borderColor: 'var(--nb-border)',
        boxShadow: 'var(--nb-shadow)',
      }}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Zap
            className="h-3.5 w-3.5"
            style={{ color: 'var(--nb-accent)' }}
            aria-hidden="true"
          />
          <h2 className="text-[11px] font-semibold tracking-wider uppercase">
            Bilancio energetico live
          </h2>
        </div>
        <span
          className="font-mono text-[11px]"
          style={{ color: 'var(--nb-text-muted)' }}
          data-testid="energy-initial"
        >
          E₀ = <strong style={{ color: 'var(--nb-text)' }}>{initialEnergy.toFixed(2)} J</strong>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        <EnergyRow
          label="Cinetica"
          symbolLatex="E_k"
          value={resolvedKinetic}
          ratio={ekRatio}
          barColor="var(--nb-accent-secondary)"
          testId="energy-kinetic"
        />
        <EnergyRow
          label="Potenziale"
          symbolLatex="E_p"
          value={resolvedPotential}
          ratio={epRatio}
          barColor="var(--nb-accent)"
          testId="energy-potential"
        />
        <EnergyRow
          label="Dissipata"
          symbolLatex="E_{\text{diss}}"
          value={resolvedDissipated}
          ratio={edissRatio}
          barColor="var(--nb-text-muted)"
          testId="energy-dissipated"
        />
      </div>
    </section>
  );
}
