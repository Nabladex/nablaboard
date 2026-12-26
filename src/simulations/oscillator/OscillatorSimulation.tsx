import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Compass,
  FileText,
  LineChart,
  Orbit,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  Waves,
} from 'lucide-react';
import {
  OSCILLATOR_PARAMETER_DEFS,
  OSCILLATOR_PRESETS,
  simulateOscillator,
  type DampingRegime,
  type OscillatorParams,
} from '../../engine/oscillator';
import { getSimulationById } from '../../simulations/registry';
import { useAppStore } from '../../store/useAppStore';
import {
  EnergyBarPanel,
  OscillatorCanvas,
  interpolateOscillatorSample,
  type OscillatorViewMode,
} from '../../components/canvas';
import { MathFormula } from '../../components/common/MathFormula';
import { WorksheetExportModal } from '../../components/common/WorksheetExportModal';
import { ParameterSlider } from '../../components/controls/ParameterSlider';
import { PlaybackBar, type PlaybackRate } from '../../components/controls/PlaybackBar';
import {
  buildOscillatorWorksheet,
  type WorksheetMetadata,
} from '../../utils/worksheetExport';

type OscillatorParamKey = keyof OscillatorParams;

const DEFAULT_PRESET =
  OSCILLATOR_PRESETS.find((preset) => preset.id === 'underdamped') ?? OSCILLATOR_PRESETS[0];

const REGIME_LABELS: Record<DampingRegime, string> = {
  undamped: 'Non smorzato',
  underdamped: 'Sottocritico',
  'critically-damped': 'Critico',
  overdamped: 'Sovracritico',
};

function formatMetric(value: number, unit: string, decimals = 2): string {
  return unit ? `${value.toFixed(decimals)} ${unit}` : value.toFixed(decimals);
}

interface MetricCardProps {
  label: string;
  symbolLatex: string;
  value: string;
  testId?: string;
}

function MetricCard({ label, symbolLatex, value, testId }: MetricCardProps) {
  return (
    <div
      className="nb-theme-transition rounded-lg border px-3 py-2.5"
      style={{
        backgroundColor: 'var(--nb-surface-muted)',
        borderColor: 'var(--nb-border)',
      }}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span style={{ color: 'var(--nb-text-muted)' }}>{label}</span>
        <span style={{ color: 'var(--nb-text)' }}>
          <MathFormula formula={symbolLatex} />
        </span>
      </div>
      <div
        className="mt-1 font-mono text-sm font-bold"
        style={{ color: 'var(--nb-accent)' }}
        data-testid={testId}
      >
        {value}
      </div>
    </div>
  );
}

interface VisualToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  icon: typeof Compass;
}

function VisualToggle({ checked, onChange, label, icon: Icon }: VisualToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="nb-theme-transition flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium"
      style={{
        backgroundColor: checked ? 'var(--nb-accent-soft)' : 'var(--nb-surface-muted)',
        borderColor: checked ? 'var(--nb-accent)' : 'var(--nb-border)',
        color: checked ? 'var(--nb-accent)' : 'var(--nb-text-muted)',
      }}
    >
      <span className="inline-flex items-center gap-2">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{label}</span>
      </span>
      <span
        className="inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors"
        style={{
          backgroundColor: checked ? 'var(--nb-accent)' : 'var(--nb-border-strong)',
          justifyContent: checked ? 'flex-end' : 'flex-start',
        }}
        aria-hidden="true"
      >
        <span
          className="h-3 w-3 rounded-full"
          style={{ backgroundColor: 'var(--nb-surface)' }}
        />
      </span>
    </button>
  );
}

export function OscillatorSimulation() {
  const theme = useAppStore((state) => state.theme);
  const isFullscreen = useAppStore((state) => state.isFullscreen);
  const meta = getSimulationById('harmonic-oscillator');

  const [params, setParams] = useState<OscillatorParams>({ ...DEFAULT_PRESET.params });
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const [viewMode, setViewMode] = useState<OscillatorViewMode>('time');

  const [showVelocityVector, setShowVelocityVector] = useState(true);
  const [showEnvelope, setShowEnvelope] = useState(true);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const lastFrameRef = useRef<number | null>(null);

  const buildWorksheet = useCallback(
    (overrides: Partial<WorksheetMetadata>) => buildOscillatorWorksheet(params, overrides),
    [params],
  );

  const simulation = useMemo(() => simulateOscillator(params), [params]);
  const duration = params.duration;

  const currentSample = useMemo(
    () => interpolateOscillatorSample(simulation.samples, currentTime),
    [simulation.samples, currentTime],
  );

  // Keep currentTime within bounds when duration changes
  useEffect(() => {
    setCurrentTime((prev) => Math.min(prev, duration));
  }, [duration]);

  // Smooth animation loop synced via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || duration <= 0) {
      lastFrameRef.current = null;
      return;
    }

    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }

    let rafId = 0;

    const tick = (timestamp: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = timestamp;
      }
      const deltaSeconds = (timestamp - lastFrameRef.current) / 1000;
      lastFrameRef.current = timestamp;

      setCurrentTime((prev) => {
        const next = prev + deltaSeconds * playbackRate;
        if (next >= duration) {
          setIsPlaying(false);
          return duration;
        }
        return next;
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [isPlaying, duration, playbackRate]);

  const handleParamChange = useCallback((id: OscillatorParamKey, nextValue: number) => {
    setActivePresetId(null);
    setParams((prev) => ({
      ...prev,
      [id]: nextValue,
    }));
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = OSCILLATOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      return;
    }
    setActivePresetId(preset.id);
    setParams({ ...preset.params });
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (duration <= 0) {
      return;
    }
    setIsPlaying((prev) => {
      if (!prev && currentTime >= duration - 1e-4) {
        setCurrentTime(0);
      }
      return !prev;
    });
  }, [duration, currentTime]);

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const handleSeek = useCallback(
    (time: number) => {
      setIsPlaying(false);
      setCurrentTime(Math.min(Math.max(0, time), duration));
    },
    [duration],
  );

  const regimeLabel = REGIME_LABELS[simulation.metrics.regime];
  const isCriticalOrOver =
    simulation.metrics.regime === 'critically-damped' ||
    simulation.metrics.regime === 'overdamped';

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      {/* Main stage */}
      <section
        aria-label="Area simulazione oscillatore armonico smorzato"
        className="bg-board-surface flex shrink-0 min-w-0 flex-col gap-3 p-4 md:p-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
      >
        {/* Header & Presets */}
        <div className="flex flex-col gap-2.5">
          <div
            className={`flex flex-wrap items-center justify-between gap-2 ${
              isFullscreen ? 'pr-32 sm:pr-48' : ''
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase"
                style={{
                  backgroundColor: 'var(--nb-accent-soft)',
                  color: 'var(--nb-accent)',
                }}
              >
                <Waves className="h-3 w-3" aria-hidden="true" />
                {meta.category}
              </span>
              <h1 className="text-lg font-bold tracking-tight md:text-xl">{meta.title}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* View mode toggle: x(t) vs phase portrait */}
              <div
                className="nb-theme-transition inline-flex items-center rounded-full border p-0.5"
                style={{
                  backgroundColor: 'var(--nb-surface)',
                  borderColor: 'var(--nb-border)',
                }}
                role="tablist"
                aria-label="Modalità grafico inferiore"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'time'}
                  onClick={() => setViewMode('time')}
                  className="nb-theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={
                    viewMode === 'time'
                      ? {
                          backgroundColor: 'var(--nb-accent)',
                          color: 'var(--nb-surface)',
                        }
                      : {
                          color: 'var(--nb-text-muted)',
                        }
                  }
                >
                  <LineChart className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Grafico x(t)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'phase'}
                  onClick={() => setViewMode('phase')}
                  className="nb-theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={
                    viewMode === 'phase'
                      ? {
                          backgroundColor: 'var(--nb-accent)',
                          color: 'var(--nb-surface)',
                        }
                      : {
                          color: 'var(--nb-text-muted)',
                        }
                  }
                >
                  <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ritratto di fase</span>
                </button>
              </div>

              <div
                className="hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] sm:inline-flex"
                style={{
                  backgroundColor: 'var(--nb-surface)',
                  borderColor: 'var(--nb-border)',
                  color: 'var(--nb-text-muted)',
                }}
              >
                <Activity
                  className="h-3 w-3"
                  style={{ color: 'var(--nb-accent)' }}
                  aria-hidden="true"
                />
                <span>RK4 · {simulation.samples.length} campioni</span>
              </div>

              <button
                type="button"
                onClick={() => setIsExportOpen(true)}
                className="nb-theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold hover:opacity-90"
                style={{
                  backgroundColor: 'var(--nb-surface)',
                  borderColor: 'var(--nb-accent)',
                  color: 'var(--nb-accent)',
                }}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Esporta Scheda</span>
              </button>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Preset rapidi oscillatore"
          >
            {OSCILLATOR_PRESETS.map((preset) => {
              const isActive = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  aria-pressed={isActive}
                  title={preset.description}
                  className="nb-theme-transition cursor-pointer rounded-full border px-3 py-1 text-xs font-medium hover:opacity-90"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--nb-accent)',
                          borderColor: 'var(--nb-accent)',
                          color: 'var(--nb-surface)',
                        }
                      : {
                          backgroundColor: 'var(--nb-surface)',
                          borderColor: 'var(--nb-border)',
                          color: 'var(--nb-text)',
                        }
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Canvas */}
        <OscillatorCanvas
          samples={simulation.samples}
          metrics={simulation.metrics}
          currentTime={currentTime}
          duration={duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode={viewMode}
          theme={theme}
          showVelocityVector={showVelocityVector}
          showEnvelope={showEnvelope}
        />

        {/* Energy Balance Panel */}
        <EnergyBarPanel
          kineticEnergy={currentSample?.kineticEnergy ?? 0}
          potentialEnergy={currentSample?.potentialEnergy ?? 0}
          dissipatedEnergy={currentSample?.dissipatedEnergy ?? 0}
          initialEnergy={simulation.metrics.initialEnergy}
        />

        {/* Playback Controls */}
        <PlaybackBar
          currentTime={currentTime}
          duration={duration}
          isPlaying={isPlaying}
          playbackRate={playbackRate}
          onTogglePlay={handleTogglePlay}
          onReset={handleReset}
          onSeek={handleSeek}
          onPlaybackRateChange={setPlaybackRate}
        />

        {/* Live Metrics & Formulas Card */}
        {!isFullscreen ? (
          <article
            className="nb-theme-transition rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--nb-surface)',
              borderColor: 'var(--nb-border)',
              boxShadow: 'var(--nb-shadow)',
            }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles
                  className="h-4 w-4"
                  style={{ color: 'var(--nb-accent)' }}
                  aria-hidden="true"
                />
                <h2 className="text-xs font-semibold tracking-wider uppercase">
                  Metriche &amp; Formule Live
                </h2>
              </div>

              <span
                data-testid="damping-regime-badge"
                className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold"
                style={
                  isCriticalOrOver
                    ? {
                        backgroundColor: 'var(--nb-accent-secondary-soft)',
                        color: 'var(--nb-accent-secondary)',
                      }
                    : simulation.metrics.regime === 'underdamped'
                      ? {
                          backgroundColor: 'var(--nb-accent-soft)',
                          color: 'var(--nb-accent)',
                        }
                      : {
                          backgroundColor: 'var(--nb-badge-bg)',
                          color: 'var(--nb-badge-text)',
                        }
                }
              >
                {regimeLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <MetricCard
                label="Pulsazione"
                symbolLatex="\omega_0"
                value={formatMetric(simulation.metrics.naturalOmega, 'rad/s')}
                testId="metric-omega0"
              />
              <MetricCard
                label="Periodo nat."
                symbolLatex="T_0"
                value={formatMetric(simulation.metrics.naturalPeriod, 's')}
                testId="metric-t0"
              />
              <MetricCard
                label="Fattore smorz."
                symbolLatex="\zeta"
                value={formatMetric(simulation.metrics.dampingRatio, '', 3)}
                testId="metric-zeta"
              />
              <MetricCard
                label="Periodo smorz."
                symbolLatex="T_d"
                value={
                  simulation.metrics.dampedPeriod !== null
                    ? formatMetric(simulation.metrics.dampedPeriod, 's')
                    : '—'
                }
                testId="metric-td"
              />
              <MetricCard
                label="Energia iniz."
                symbolLatex="E_0"
                value={formatMetric(simulation.metrics.initialEnergy, 'J')}
                testId="metric-e0"
              />
              <MetricCard
                label="Spost. max"
                symbolLatex="|x|_{\max}"
                value={formatMetric(simulation.metrics.maxDisplacement, 'm')}
                testId="metric-xmax"
              />
            </div>

            <div
              className="mt-3 grid grid-cols-1 gap-2 border-t pt-3 md:grid-cols-2"
              style={{ borderColor: 'var(--nb-border)' }}
            >
              <div
                className="rounded-lg px-3 py-2 text-center"
                style={{ backgroundColor: 'var(--nb-surface-muted)' }}
              >
                <p
                  className="mb-1 text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--nb-text-muted)' }}
                >
                  Equazione differenziale del moto
                </p>
                <MathFormula
                  formula="m\ddot{x} + c\dot{x} + kx = 0"
                  className="text-xs sm:text-sm"
                />
              </div>

              <div
                className="rounded-lg px-3 py-2 text-center"
                style={{ backgroundColor: 'var(--nb-surface-muted)' }}
              >
                <p
                  className="mb-1 text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--nb-text-muted)' }}
                >
                  Fattore di smorzamento
                </p>
                <MathFormula
                  formula="\zeta = \frac{c}{2\sqrt{mk}},\quad \omega_0 = \sqrt{\frac{k}{m}}"
                  className="text-xs sm:text-sm"
                />
              </div>
            </div>
          </article>
        ) : null}
      </section>

      {/* Right Control Panel */}
      {!isFullscreen ? (
        <aside
          aria-label="Pannello controlli simulazione"
          className="nb-theme-transition flex w-full shrink-0 flex-col border-t lg:w-80 lg:border-t-0 lg:border-l"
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
              <h2 className="text-xs font-semibold tracking-wider uppercase">Parametri</h2>
            </div>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase"
              style={{
                backgroundColor: 'var(--nb-accent-soft)',
                color: 'var(--nb-accent)',
              }}
            >
              Live
            </span>
          </div>

          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            {OSCILLATOR_PARAMETER_DEFS.map((def) => {
              const key = def.id as OscillatorParamKey;
              return (
                <ParameterSlider
                  key={def.id}
                  definition={def}
                  value={params[key]}
                  onChange={(next) => handleParamChange(key, next)}
                />
              );
            })}

            <div
              className="mt-1 flex flex-col gap-2 border-t pt-3"
              style={{ borderColor: 'var(--nb-border)' }}
            >
              <h3
                className="text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: 'var(--nb-text-muted)' }}
              >
                Livelli visivi
              </h3>
              <VisualToggle
                checked={showVelocityVector}
                onChange={setShowVelocityVector}
                label="Vettore velocità e forza elastica"
                icon={Compass}
              />
              <VisualToggle
                checked={showEnvelope}
                onChange={setShowEnvelope}
                label="Inviluppo di smorzamento"
                icon={TrendingDown}
              />
            </div>
          </div>
        </aside>
      ) : null}

      <WorksheetExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        buildDocument={buildWorksheet}
      />
    </div>
  );
}
