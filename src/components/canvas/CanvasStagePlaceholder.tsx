import { Activity, Compass } from 'lucide-react';
import { getSimulationById } from '../../simulations/registry';
import { useAppStore } from '../../store/useAppStore';
import { MathFormula } from '../common/MathFormula';

export function CanvasStagePlaceholder() {
  const activeSimulationId = useAppStore((state) => state.activeSimulation);
  const simulation = getSimulationById(activeSimulationId);

  return (
    <section
      aria-label="Area simulazione"
      className="bg-board-surface relative flex flex-1 flex-col items-center justify-center overflow-auto p-6 md:p-10"
    >
      {/* Subtle coordinate badge */}
      <div
        className="nb-theme-transition pointer-events-none absolute top-4 left-4 hidden items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] sm:flex"
        style={{
          backgroundColor: 'var(--nb-surface)',
          borderColor: 'var(--nb-border)',
          color: 'var(--nb-text-muted)',
        }}
      >
        <Compass className="h-3.5 w-3.5" style={{ color: 'var(--nb-accent)' }} aria-hidden="true" />
        <span>Canvas 2D pronto · Origine (0, 0)</span>
      </div>

      {/* Initial Wave 0 formula card */}
      <article
        className="nb-theme-transition w-full max-w-2xl rounded-2xl border p-6 md:p-8"
        style={{
          backgroundColor: 'var(--nb-surface)',
          borderColor: 'var(--nb-border)',
          boxShadow: 'var(--nb-shadow)',
        }}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wider uppercase"
            style={{
              backgroundColor: 'var(--nb-accent-soft)',
              color: 'var(--nb-accent)',
            }}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            {simulation.category}
          </span>
          <span
            className="font-mono text-[11px]"
            style={{ color: 'var(--nb-text-muted)' }}
          >
            Modulo attivo · Wave 0
          </span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{simulation.title}</h1>
        <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--nb-text-muted)' }}>
          {simulation.shortDescription}
        </p>

        <div
          className="nb-theme-transition mt-6 rounded-xl border px-4 py-5 text-center md:px-6"
          style={{
            backgroundColor: 'var(--nb-surface-muted)',
            borderColor: 'var(--nb-border)',
          }}
        >
          <p
            className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: 'var(--nb-text-muted)' }}
          >
            {simulation.formulaLabel}
          </p>
          <MathFormula display formula={simulation.formulaLatex} className="text-lg md:text-xl" />
        </div>

        <div
          className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4 text-xs"
          style={{ borderColor: 'var(--nb-border)', color: 'var(--nb-text-muted)' }}
        >
          <span className="inline-flex items-center gap-1.5">
            <MathFormula formula="v_0" /> velocità iniziale
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MathFormula formula="\theta" /> angolo di lancio
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MathFormula formula="g" /> accelerazione di gravità
          </span>
        </div>
      </article>
    </section>
  );
}
