import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  FileText,
  FunctionSquare,
  Hand,
  LineChart,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  CALCULUS_FUNCTION_LABELS,
  CALCULUS_PARAMETER_DEFS,
  CALCULUS_PRESETS,
  computeRiemannIntegral,
  computeTangentLineFromEvaluation,
  evaluateCalculusFunction,
  formatCalculusLatex,
  resolveCalculusDomain,
  sampleCalculusCurve,
  sanitizeCalculusParams,
  type CalculusFunctionId,
  type CalculusParams,
  type CalculusSimulationResult,
  type FunctionEvaluation,
  type RiemannMethod,
} from '../../engine/calculus';
import { getSimulationById } from '../../simulations/registry';
import { useAppStore } from '../../store/useAppStore';
import { CalculusCanvas } from '../../components/canvas/CalculusCanvas';
import { MathFormula } from '../../components/common/MathFormula';
import { WorksheetExportFallback } from '../../components/common/WorksheetExportFallback';
import { ParameterSlider } from '../../components/controls/ParameterSlider';
import type { WorksheetMetadata } from '../../utils/worksheetCore';

interface LazyCalculusWorksheetExportProps {
  params: CalculusParams;
  simulation: CalculusSimulationResult;
  pointEval: FunctionEvaluation;
  onClose: () => void;
}

const LazyCalculusWorksheetExport = lazy(async () => {
  const [{ WorksheetExportModal }, { buildCalculusWorksheet }] = await Promise.all([
    import('../../components/common/WorksheetExportModal'),
    import('../../utils/worksheetCalculus'),
  ]);

  function CalculusWorksheetExport({
    params,
    simulation,
    pointEval,
    onClose,
  }: LazyCalculusWorksheetExportProps) {
    const buildDocument = useCallback(
      (overrides: Partial<WorksheetMetadata>) =>
        buildCalculusWorksheet(params, overrides, { simulation, pointEval }),
      [params, simulation, pointEval],
    );

    return (
      <WorksheetExportModal
        isOpen
        onClose={onClose}
        buildDocument={buildDocument}
      />
    );
  }

  return { default: CalculusWorksheetExport };
});

type NumericCalculusParamKey =
  | 'a'
  | 'b'
  | 'c'
  | 'xPoint'
  | 'intervalStart'
  | 'intervalEnd'
  | 'riemannCount';

const DEFAULT_PRESET =
  CALCULUS_PRESETS.find((preset) => preset.id === 'parabola-tangent') ?? CALCULUS_PRESETS[0];

const FUNCTION_ORDER: readonly CalculusFunctionId[] = [
  'polynomial',
  'trig',
  'exponential',
  'rational',
];

const FUNCTION_SHORT_LABELS: Record<CalculusFunctionId, string> = {
  polynomial: 'Polinomio',
  trig: 'Sinusoide',
  exponential: 'Esponenziale',
  rational: 'Razionale',
};

const RIEMANN_METHODS: readonly { id: RiemannMethod; label: string }[] = [
  { id: 'left', label: 'Sinistra' },
  { id: 'right', label: 'Destra' },
  { id: 'midpoint', label: 'Punto medio' },
  { id: 'trapezoid', label: 'Trapezi' },
];

const X_POINT_DEF = CALCULUS_PARAMETER_DEFS.find((def) => def.id === 'xPoint');

function getConcavityLabel(secondDerivative: number): string {
  if (secondDerivative > 1e-4) return 'Convessa';
  if (secondDerivative < -1e-4) return 'Concava';
  return 'Flesso';
}

interface MetricCardProps {
  label: string;
  symbolLatex: string;
  value: string;
  subvalue?: string;
  testId?: string;
}

function MetricCard({ label, symbolLatex, value, subvalue, testId }: MetricCardProps) {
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
      {subvalue ? (
        <div
          className="mt-0.5 font-mono text-[10px]"
          style={{ color: 'var(--nb-text-muted)' }}
        >
          {subvalue}
        </div>
      ) : null}
    </div>
  );
}

interface QuickToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  icon: typeof TrendingUp;
}

function QuickToggle({ checked, onChange, label, icon: Icon }: QuickToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="nb-theme-transition inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium hover:opacity-90"
      style={
        checked
          ? {
              backgroundColor: 'var(--nb-accent-soft)',
              borderColor: 'var(--nb-accent)',
              color: 'var(--nb-accent)',
            }
          : {
              backgroundColor: 'var(--nb-surface)',
              borderColor: 'var(--nb-border)',
              color: 'var(--nb-text-muted)',
            }
      }
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

export function CalculusSimulation() {
  const theme = useAppStore((state) => state.theme);
  const isFullscreen = useAppStore((state) => state.isFullscreen);
  const meta = getSimulationById('calculus');

  const [params, setParams] = useState<CalculusParams>({ ...DEFAULT_PRESET.params });
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const xPointRef = useRef(params.xPoint);
  xPointRef.current = params.xPoint;

  const [showTangent, setShowTangent] = useState(true);
  const [showRiemann, setShowRiemann] = useState(true);
  const [showDerivative, setShowDerivative] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const {
    functionId,
    a,
    b,
    c,
    xPoint,
    intervalStart,
    intervalEnd,
    riemannCount,
    riemannMethod,
  } = params;

  const [domainMin, domainMax] = resolveCalculusDomain({
    intervalStart,
    intervalEnd,
    xPoint,
  });

  const domain = useMemo<[number, number]>(
    () => [domainMin, domainMax],
    [domainMin, domainMax],
  );

  const samples = useMemo(
    () => sampleCalculusCurve({ functionId, a, b, c }, [domainMin, domainMax]),
    [functionId, a, b, c, domainMin, domainMax],
  );

  const integral = useMemo(
    () =>
      computeRiemannIntegral({
        functionId,
        a,
        b,
        c,
        xPoint: 0,
        intervalStart,
        intervalEnd,
        riemannCount,
        riemannMethod,
      }),
    [functionId, a, b, c, intervalStart, intervalEnd, riemannCount, riemannMethod],
  );

  const { functionLatex, derivativeLatex } = useMemo(
    () =>
      formatCalculusLatex({
        functionId,
        a,
        b,
        c,
        xPoint: 0,
        intervalStart: 0,
        intervalEnd: 0,
        riemannCount: 1,
        riemannMethod: 'midpoint',
      }),
    [functionId, a, b, c],
  );

  const { pointEval, tangent } = useMemo(() => {
    const evaluation = evaluateCalculusFunction(
      {
        functionId,
        a,
        b,
        c,
        xPoint,
        intervalStart: 0,
        intervalEnd: 0,
        riemannCount: 1,
        riemannMethod: 'midpoint',
      },
      xPoint,
    );
    return {
      pointEval: evaluation,
      tangent: computeTangentLineFromEvaluation(evaluation),
    };
  }, [functionId, a, b, c, xPoint]);

  const simulation = useMemo<CalculusSimulationResult>(
    () => ({
      params: sanitizeCalculusParams(params),
      domain,
      samples,
      tangent,
      integral,
      functionLatex,
      derivativeLatex,
    }),
    [params, domain, samples, tangent, integral, functionLatex, derivativeLatex],
  );

  const handleCloseExport = useCallback(() => setIsExportOpen(false), []);

  const concavityLabel = getConcavityLabel(pointEval.secondDerivative);
  const relativeErrorPercent = (simulation.integral.relativeError * 100).toFixed(2);
  const activeFunctionMeta = CALCULUS_FUNCTION_LABELS[params.functionId];

  const handleParamChange = useCallback(
    (key: NumericCalculusParamKey, nextValue: number) => {
      setActivePresetId(null);
      setParams((prev) => ({
        ...prev,
        [key]: nextValue,
      }));
    },
    [],
  );

  const handleChangeXPoint = useCallback((nextX: number) => {
    if (Object.is(xPointRef.current, nextX)) {
      return;
    }
    xPointRef.current = nextX;
    setActivePresetId(null);
    setParams((prev) =>
      Object.is(prev.xPoint, nextX)
        ? prev
        : {
            ...prev,
            xPoint: nextX,
          },
    );
  }, []);

  const handleSelectFunction = useCallback((functionId: CalculusFunctionId) => {
    setActivePresetId(null);
    setParams((prev) => ({
      ...prev,
      functionId,
    }));
  }, []);

  const handleSelectRiemannMethod = useCallback((riemannMethod: RiemannMethod) => {
    setActivePresetId(null);
    setParams((prev) => ({
      ...prev,
      riemannMethod,
    }));
  }, []);

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = CALCULUS_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      return;
    }
    setActivePresetId(preset.id);
    setParams({ ...preset.params });
  }, []);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      {/* Main stage */}
      <section
        aria-label="Area simulazione derivate e integrali"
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
                <Sigma className="h-3 w-3" aria-hidden="true" />
                {meta.category}
              </span>
              <h1 className="text-lg font-bold tracking-tight md:text-xl">{meta.title}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Function family selector */}
              <div
                className="nb-theme-transition inline-flex flex-wrap items-center rounded-full border p-0.5"
                style={{
                  backgroundColor: 'var(--nb-surface)',
                  borderColor: 'var(--nb-border)',
                }}
                role="group"
                aria-label="Famiglia di funzioni"
              >
                {FUNCTION_ORDER.map((id) => {
                  const isActive = params.functionId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isActive}
                      title={CALCULUS_FUNCTION_LABELS[id].description}
                      onClick={() => handleSelectFunction(id)}
                      className="nb-theme-transition cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium"
                      style={
                        isActive
                          ? {
                              backgroundColor: 'var(--nb-accent)',
                              color: 'var(--nb-surface)',
                            }
                          : {
                              color: 'var(--nb-text-muted)',
                            }
                      }
                    >
                      {FUNCTION_SHORT_LABELS[id]}
                    </button>
                  );
                })}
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

          {/* Preset pills */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Preset rapidi analisi"
          >
            {CALCULUS_PRESETS.map((preset) => {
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
        <div className="flex flex-col gap-1.5">
          <CalculusCanvas
            simulation={simulation}
            theme={theme}
            showTangent={showTangent}
            showRiemann={showRiemann}
            showDerivative={showDerivative}
            minXPoint={X_POINT_DEF?.min ?? -5}
            maxXPoint={X_POINT_DEF?.max ?? 5}
            xPointStep={X_POINT_DEF?.step ?? 0.1}
            onChangeXPoint={handleChangeXPoint}
          />
          <p
            className="inline-flex items-center gap-1.5 px-1 text-[11px]"
            style={{ color: 'var(--nb-text-muted)' }}
          >
            <Hand className="h-3 w-3" aria-hidden="true" />
            <span>
              Trascina il punto sulla curva per muovere la tangente (o usa le frecce da tastiera)
            </span>
          </p>
        </div>

        {/* Quick Riemann & Layer Controls Bar */}
        <div
          className="nb-theme-transition flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5"
          style={{
            backgroundColor: 'var(--nb-surface)',
            borderColor: 'var(--nb-border)',
            boxShadow: 'var(--nb-shadow)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-[11px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--nb-text-muted)' }}
            >
              Metodo Riemann
            </span>
            <div
              className="nb-theme-transition inline-flex flex-wrap items-center rounded-full border p-0.5"
              style={{
                backgroundColor: 'var(--nb-surface-muted)',
                borderColor: 'var(--nb-border)',
              }}
              role="group"
              aria-label="Metodo di approssimazione di Riemann"
            >
              {RIEMANN_METHODS.map((method) => {
                const isActive = params.riemannMethod === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleSelectRiemannMethod(method.id)}
                    className="nb-theme-transition cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--nb-accent)',
                            color: 'var(--nb-surface)',
                          }
                        : {
                            color: 'var(--nb-text-muted)',
                          }
                    }
                  >
                    {method.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Livelli visivi"
          >
            <QuickToggle
              checked={showTangent}
              onChange={setShowTangent}
              label="Mostra tangente"
              icon={TrendingUp}
            />
            <QuickToggle
              checked={showRiemann}
              onChange={setShowRiemann}
              label="Mostra area Riemann"
              icon={BarChart3}
            />
            <QuickToggle
              checked={showDerivative}
              onChange={setShowDerivative}
              label="Mostra curva f'(x)"
              icon={LineChart}
            />
          </div>
        </div>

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
                data-testid="calculus-concavity-badge"
                className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold"
                style={
                  concavityLabel === 'Convessa'
                    ? {
                        backgroundColor: 'var(--nb-accent-soft)',
                        color: 'var(--nb-accent)',
                      }
                    : concavityLabel === 'Concava'
                      ? {
                          backgroundColor: 'var(--nb-accent-secondary-soft)',
                          color: 'var(--nb-accent-secondary)',
                        }
                      : {
                          backgroundColor: 'var(--nb-badge-bg)',
                          color: 'var(--nb-badge-text)',
                        }
                }
              >
                {concavityLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <MetricCard
                label="Valore"
                symbolLatex="f(x_0)"
                value={pointEval.y.toFixed(2)}
                testId="metric-fx0"
              />
              <MetricCard
                label="Pendenza"
                symbolLatex="f'(x_0)"
                value={pointEval.derivative.toFixed(2)}
                testId="metric-dfx0"
              />
              <MetricCard
                label="Concavità"
                symbolLatex="f''(x_0)"
                value={concavityLabel}
                subvalue={pointEval.secondDerivative.toFixed(2)}
                testId="metric-concavity"
              />
              <MetricCard
                label="Area Riemann"
                symbolLatex="S_n"
                value={simulation.integral.approximateArea.toFixed(2)}
                testId="metric-riemann-area"
              />
              <MetricCard
                label="Integrale esatto"
                symbolLatex="\int f"
                value={simulation.integral.exactArea.toFixed(2)}
                testId="metric-exact-integral"
              />
              <MetricCard
                label="Errore"
                symbolLatex="|E|"
                value={simulation.integral.absoluteError.toFixed(3)}
                subvalue={`${relativeErrorPercent}% rel.`}
                testId="metric-integral-error"
              />
            </div>

            <div
              className="mt-3 grid grid-cols-1 gap-2 border-t pt-3 md:grid-cols-3"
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
                  Funzione f(x)
                </p>
                <MathFormula
                  formula={simulation.functionLatex}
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
                  Derivata prima f&apos;(x)
                </p>
                <MathFormula
                  formula={simulation.derivativeLatex}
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
                  Retta tangente in x₀
                </p>
                <MathFormula
                  formula={simulation.tangent.equationLatex}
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
            {/* Active function family reference card */}
            <div
              className="rounded-xl border px-3 py-2.5"
              style={{
                backgroundColor: 'var(--nb-surface-muted)',
                borderColor: 'var(--nb-border)',
              }}
            >
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold">
                <FunctionSquare
                  className="h-3.5 w-3.5"
                  style={{ color: 'var(--nb-accent)' }}
                  aria-hidden="true"
                />
                <span>{activeFunctionMeta.label}</span>
              </div>
              <div className="py-0.5 text-center">
                <MathFormula formula={activeFunctionMeta.formulaLatex} className="text-xs" />
              </div>
              <p
                className="mt-1 text-[10px] leading-snug"
                style={{ color: 'var(--nb-text-muted)' }}
              >
                {activeFunctionMeta.description}
              </p>
            </div>

            {CALCULUS_PARAMETER_DEFS.map((def) => {
              const key = def.id as NumericCalculusParamKey;
              return (
                <ParameterSlider
                  key={def.id}
                  definition={def}
                  value={params[key]}
                  onChange={(next) => handleParamChange(key, next)}
                />
              );
            })}
          </div>
        </aside>
      ) : null}

      {isExportOpen ? (
        <Suspense fallback={<WorksheetExportFallback onClose={handleCloseExport} />}>
          <LazyCalculusWorksheetExport
            params={params}
            simulation={simulation}
            pointEval={pointEval}
            onClose={handleCloseExport}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
