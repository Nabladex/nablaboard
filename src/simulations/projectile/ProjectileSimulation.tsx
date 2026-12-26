import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Compass,
  Eye,
  FileText,
  Flag,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  PROJECTILE_PARAMETER_DEFS,
  PROJECTILE_PRESETS,
  computeIdealProjectileMetrics,
  sampleIdealTrajectory,
  simulateProjectile,
  type ProjectileParams,
} from '../../engine/projectile';
import { getSimulationById } from '../../simulations/registry';
import { useAppStore } from '../../store/useAppStore';
import { ProjectileCanvas } from '../../components/canvas/ProjectileCanvas';
import { MathFormula } from '../../components/common/MathFormula';
import { WorksheetExportModal } from '../../components/common/WorksheetExportModal';
import { ParameterSlider } from '../../components/controls/ParameterSlider';
import { PlaybackBar, type PlaybackRate } from '../../components/controls/PlaybackBar';
import {
  buildProjectileWorksheet,
  type WorksheetMetadata,
} from '../../utils/worksheetExport';

type ProjectileParamKey = keyof ProjectileParams;

const DEFAULT_PRESET = PROJECTILE_PRESETS[0];

function formatMetric(value: number, unit: string, decimals = 2): string {
  return `${value.toFixed(decimals)} ${unit}`;
}

interface MetricCardProps {
  label: string;
  symbolLatex: string;
  value: string;
  idealValue?: string;
  testId?: string;
}

function MetricCard({ label, symbolLatex, value, idealValue, testId }: MetricCardProps) {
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
      {idealValue ? (
        <div
          className="mt-0.5 font-mono text-[10px]"
          style={{ color: 'var(--nb-text-muted)' }}
        >
          ideale: {idealValue}
        </div>
      ) : null}
    </div>
  );
}

interface VisualToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  icon: typeof Eye;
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

export function ProjectileSimulation() {
  const theme = useAppStore((state) => state.theme);
  const isFullscreen = useAppStore((state) => state.isFullscreen);
  const meta = getSimulationById('projectile-motion');

  const [params, setParams] = useState<ProjectileParams>(DEFAULT_PRESET.params);
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);

  const [showVelocityVectors, setShowVelocityVectors] = useState(true);
  const [showPeakMarker, setShowPeakMarker] = useState(true);
  const [showIdealTrajectory, setShowIdealTrajectory] = useState(true);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const lastFrameRef = useRef<number | null>(null);

  const buildWorksheet = useCallback(
    (overrides: Partial<WorksheetMetadata>) => buildProjectileWorksheet(params, overrides),
    [params],
  );

  const simulation = useMemo(() => simulateProjectile(params), [params]);
  const hasDrag = params.dragCoeff > 0;

  const idealMetrics = useMemo(
    () => (hasDrag ? computeIdealProjectileMetrics({ ...params, dragCoeff: 0 }) : null),
    [params, hasDrag],
  );

  const idealSamples = useMemo(
    () => (hasDrag ? sampleIdealTrajectory({ ...params, dragCoeff: 0 }, 120) : []),
    [params, hasDrag],
  );

  const duration = simulation.metrics.flightTime;

  // Keep currentTime inside valid bounds when parameters change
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

  const handleParamChange = useCallback((id: ProjectileParamKey, nextValue: number) => {
    setActivePresetId(null);
    setParams((prev) => ({
      ...prev,
      [id]: nextValue,
    }));
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = PROJECTILE_PRESETS.find((p) => p.id === presetId);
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

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      {/* Main stage: Presets + Canvas + Playback + Live Metrics */}
      <section
        aria-label="Area simulazione moto parabolico"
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
                <Activity className="h-3 w-3" aria-hidden="true" />
                {meta.category}
              </span>
              <h1 className="text-lg font-bold tracking-tight md:text-xl">{meta.title}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] sm:inline-flex"
                style={{
                  backgroundColor: 'var(--nb-surface)',
                  borderColor: 'var(--nb-border)',
                  color: 'var(--nb-text-muted)',
                }}
              >
                <Compass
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
            aria-label="Preset rapidi"
          >
            {PROJECTILE_PRESETS.map((preset) => {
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
        <ProjectileCanvas
          samples={simulation.samples}
          idealSamples={idealSamples}
          metrics={simulation.metrics}
          currentTime={currentTime}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme={theme}
          showVelocityVectors={showVelocityVectors}
          showPeakMarker={showPeakMarker}
          showIdealTrajectory={showIdealTrajectory}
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
              {hasDrag ? (
                <span
                  className="rounded-full px-2 py-0.5 font-mono text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--nb-accent-secondary-soft)',
                    color: 'var(--nb-accent-secondary)',
                  }}
                >
                  Attrito quadratico attivo
                </span>
              ) : (
                <span
                  className="rounded-full px-2 py-0.5 font-mono text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--nb-badge-bg)',
                    color: 'var(--nb-badge-text)',
                  }}
                >
                  Caso ideale (k = 0)
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
              <MetricCard
                label="Gittata"
                symbolLatex="R"
                value={formatMetric(simulation.metrics.range, 'm')}
                idealValue={idealMetrics ? formatMetric(idealMetrics.range, 'm') : undefined}
                testId="metric-range"
              />
              <MetricCard
                label="Altezza max"
                symbolLatex="H_{\max}"
                value={formatMetric(simulation.metrics.maxHeight, 'm')}
                idealValue={idealMetrics ? formatMetric(idealMetrics.maxHeight, 'm') : undefined}
                testId="metric-max-height"
              />
              <MetricCard
                label="Tempo di volo"
                symbolLatex="T"
                value={formatMetric(simulation.metrics.flightTime, 's')}
                idealValue={idealMetrics ? formatMetric(idealMetrics.flightTime, 's') : undefined}
                testId="metric-flight-time"
              />
              <MetricCard
                label="Velocità impatto"
                symbolLatex="v_f"
                value={formatMetric(simulation.metrics.impactSpeed, 'm/s')}
                idealValue={
                  idealMetrics ? formatMetric(idealMetrics.impactSpeed, 'm/s') : undefined
                }
                testId="metric-impact-speed"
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
                  Leggi orarie (ideali)
                </p>
                <MathFormula
                  formula="x(t) = v_0 \cos(\theta)\,t,\quad y(t) = y_0 + v_0 \sin(\theta)\,t - \tfrac{1}{2}gt^2"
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
                  Modello di attrito quadratico
                </p>
                <MathFormula
                  formula="\vec{a}_{\text{drag}} = -k\,|\vec{v}|\,\vec{v},\quad k = \frac{c}{m}"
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
            {PROJECTILE_PARAMETER_DEFS.map((def) => {
              const key = def.id as ProjectileParamKey;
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
                checked={showVelocityVectors}
                onChange={setShowVelocityVectors}
                label="Vettori velocità (v, vx, vy)"
                icon={Compass}
              />
              <VisualToggle
                checked={showPeakMarker}
                onChange={setShowPeakMarker}
                label="Marcatore altezza massima"
                icon={Flag}
              />
              <VisualToggle
                checked={showIdealTrajectory}
                onChange={setShowIdealTrajectory}
                label="Traiettoria ideale (k = 0)"
                icon={Eye}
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
