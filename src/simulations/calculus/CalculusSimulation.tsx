import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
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
  type IntegralResult,
  type RiemannMethod,
  type TangentLineResult,
} from '../../engine/calculus';
import type { ParameterDefinition } from '../../engine/types';
import { getSimulationById } from '../../simulations/registry';
import { useAppStore, type ThemeMode } from '../../store/useAppStore';
import { CalculusCanvas } from '../../components/canvas/CalculusCanvas';
import { MathFormula } from '../../components/common/MathFormula';
import { VisualToggle } from '../../components/common/VisualToggle';
import { WorksheetExportFallback } from '../../components/common/WorksheetExportFallback';
import { ParameterSlider } from '../../components/controls/ParameterSlider';
import type { WorksheetMetadata } from '../../utils/worksheetCore';

const MemoMathFormula = memo(MathFormula);
const MemoParameterSlider = memo(ParameterSlider);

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

type SharedCalculusParams = Omit<CalculusParams, 'xPoint'>;

type SharedNumericCalculusParamKey =
  | 'a'
  | 'b'
  | 'c'
  | 'intervalStart'
  | 'intervalEnd'
  | 'riemannCount';

interface CurveParams {
  functionId: CalculusFunctionId;
  a: number;
  b: number;
  c: number;
}

interface PointSnapshot {
  xPoint: number;
  pointEval: FunctionEvaluation;
  tangent: TangentLineResult;
}

const DYNAMIC_FORMULA_THROTTLE_MS = 100;

const CURVE_SLIDER_IDS = new Set([
  'param-slider-a',
  'param-slider-b',
  'param-slider-c',
]);

class CalculusInteractiveStore {
  private xPoint: number;
  private isTangentDragging = false;
  private isCurveDragging = false;
  private curveParams: CurveParams;
  private cachedSnapshot: PointSnapshot | null = null;
  private xPointListeners = new Set<() => void>();
  private tangentDragListeners = new Set<() => void>();
  private curveDragListeners = new Set<() => void>();

  constructor(initialParams: CalculusParams) {
    this.xPoint = initialParams.xPoint;
    this.curveParams = {
      functionId: initialParams.functionId,
      a: initialParams.a,
      b: initialParams.b,
      c: initialParams.c,
    };
  }

  subscribeXPoint = (listener: () => void) => {
    this.xPointListeners.add(listener);
    return () => {
      this.xPointListeners.delete(listener);
    };
  };

  subscribeTangentDrag = (listener: () => void) => {
    this.tangentDragListeners.add(listener);
    return () => {
      this.tangentDragListeners.delete(listener);
    };
  };

  subscribeCurveDrag = (listener: () => void) => {
    this.curveDragListeners.add(listener);
    return () => {
      this.curveDragListeners.delete(listener);
    };
  };

  getXPoint = (): number => this.xPoint;

  getTangentThrottled = (): boolean => this.isTangentDragging || this.isCurveDragging;

  getCurveThrottled = (): boolean => this.isCurveDragging;

  getPointSnapshot = (): PointSnapshot => {
    if (this.cachedSnapshot !== null) {
      return this.cachedSnapshot;
    }
    const { functionId, a, b, c } = this.curveParams;
    const evaluation = evaluateCalculusFunction(
      {
        functionId,
        a,
        b,
        c,
        xPoint: this.xPoint,
        intervalStart: 0,
        intervalEnd: 0,
        riemannCount: 1,
        riemannMethod: 'midpoint',
      },
      this.xPoint,
    );
    this.cachedSnapshot = {
      xPoint: this.xPoint,
      pointEval: evaluation,
      tangent: computeTangentLineFromEvaluation(evaluation),
    };
    return this.cachedSnapshot;
  };

  syncCurveParams(next: CurveParams): void {
    const prev = this.curveParams;
    if (
      prev.functionId === next.functionId &&
      Object.is(prev.a, next.a) &&
      Object.is(prev.b, next.b) &&
      Object.is(prev.c, next.c)
    ) {
      return;
    }
    this.curveParams = next;
    this.cachedSnapshot = null;
  }

  setXPoint(nextX: number): boolean {
    if (Object.is(this.xPoint, nextX)) {
      return false;
    }
    this.xPoint = nextX;
    this.cachedSnapshot = null;
    for (const listener of this.xPointListeners) {
      listener();
    }
    return true;
  }

  syncPreset(nextCurve: CurveParams, nextXPoint: number): void {
    const curveChanged =
      this.curveParams.functionId !== nextCurve.functionId ||
      !Object.is(this.curveParams.a, nextCurve.a) ||
      !Object.is(this.curveParams.b, nextCurve.b) ||
      !Object.is(this.curveParams.c, nextCurve.c);
    const xChanged = !Object.is(this.xPoint, nextXPoint);

    if (curveChanged) {
      this.curveParams = nextCurve;
    }
    if (xChanged) {
      this.xPoint = nextXPoint;
    }
    if (curveChanged || xChanged) {
      this.cachedSnapshot = null;
    }
    if (xChanged) {
      for (const listener of this.xPointListeners) {
        listener();
      }
    }
  }

  setTangentDragging(nextDragging: boolean): void {
    if (this.isTangentDragging === nextDragging) {
      return;
    }
    const prevThrottled = this.getTangentThrottled();
    this.isTangentDragging = nextDragging;
    if (this.getTangentThrottled() !== prevThrottled) {
      for (const listener of this.tangentDragListeners) {
        listener();
      }
    }
  }

  setCurveDragging(nextDragging: boolean): void {
    if (this.isCurveDragging === nextDragging) {
      return;
    }
    const prevTangentThrottled = this.getTangentThrottled();
    this.isCurveDragging = nextDragging;
    for (const listener of this.curveDragListeners) {
      listener();
    }
    if (this.getTangentThrottled() !== prevTangentThrottled) {
      for (const listener of this.tangentDragListeners) {
        listener();
      }
    }
  }

  clearDragging(): void {
    this.setTangentDragging(false);
    this.setCurveDragging(false);
  }
}

const DEFAULT_PRESET =
  CALCULUS_PRESETS.find((preset) => preset.id === 'parabola-tangent') ?? CALCULUS_PRESETS[0];

const DEFAULT_SHARED_PARAMS: SharedCalculusParams = {
  functionId: DEFAULT_PRESET.params.functionId,
  a: DEFAULT_PRESET.params.a,
  b: DEFAULT_PRESET.params.b,
  c: DEFAULT_PRESET.params.c,
  intervalStart: DEFAULT_PRESET.params.intervalStart,
  intervalEnd: DEFAULT_PRESET.params.intervalEnd,
  riemannCount: DEFAULT_PRESET.params.riemannCount,
  riemannMethod: DEFAULT_PRESET.params.riemannMethod,
};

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

const MetricCard = memo(function MetricCard({
  label,
  symbolLatex,
  value,
  subvalue,
  testId,
}: MetricCardProps) {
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
          <MemoMathFormula formula={symbolLatex} />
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
});

interface CalculusCanvasSectionProps {
  store: CalculusInteractiveStore;
  sharedParams: SharedCalculusParams;
  curveParams: CurveParams;
  integral: IntegralResult;
  functionLatex: string;
  derivativeLatex: string;
  theme: ThemeMode;
  showTangent: boolean;
  showRiemann: boolean;
  showDerivative: boolean;
  onChangeXPoint: (nextX: number) => void;
}

const CalculusCanvasSection = memo(function CalculusCanvasSection({
  store,
  sharedParams,
  curveParams,
  integral,
  functionLatex,
  derivativeLatex,
  theme,
  showTangent,
  showRiemann,
  showDerivative,
  onChangeXPoint,
}: CalculusCanvasSectionProps) {
  const { xPoint, tangent } = useSyncExternalStore(
    store.subscribeXPoint,
    store.getPointSnapshot,
  );

  const [domainMin, domainMax] = resolveCalculusDomain({
    intervalStart: sharedParams.intervalStart,
    intervalEnd: sharedParams.intervalEnd,
    xPoint,
  });

  const domain = useMemo<[number, number]>(
    () => [domainMin, domainMax],
    [domainMin, domainMax],
  );

  const samples = useMemo(
    () => sampleCalculusCurve(curveParams, [domainMin, domainMax]),
    [curveParams, domainMin, domainMax],
  );

  const simulation = useMemo<CalculusSimulationResult>(
    () => ({
      params: sanitizeCalculusParams({ ...sharedParams, xPoint }),
      domain,
      samples,
      tangent,
      integral,
      functionLatex,
      derivativeLatex,
    }),
    [sharedParams, xPoint, domain, samples, tangent, integral, functionLatex, derivativeLatex],
  );

  const handlePointerDownCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.target instanceof HTMLCanvasElement) {
        store.setTangentDragging(true);
      }
    },
    [store],
  );

  const handlePointerEndCapture = useCallback(() => {
    store.setTangentDragging(false);
  }, [store]);

  return (
    <div
      className="flex flex-col gap-1.5"
      onPointerDownCapture={handlePointerDownCapture}
      onPointerUpCapture={handlePointerEndCapture}
      onPointerCancelCapture={handlePointerEndCapture}
    >
      <CalculusCanvas
        simulation={simulation}
        theme={theme}
        showTangent={showTangent}
        showRiemann={showRiemann}
        showDerivative={showDerivative}
        minXPoint={X_POINT_DEF?.min ?? -5}
        maxXPoint={X_POINT_DEF?.max ?? 5}
        xPointStep={X_POINT_DEF?.step ?? 0.1}
        onChangeXPoint={onChangeXPoint}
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
  );
});

interface PointSubscriberProps {
  store: CalculusInteractiveStore;
  curveParams: CurveParams;
}

const ConcavityBadge = memo(function ConcavityBadge({
  store,
  curveParams: _curveParams,
}: PointSubscriberProps) {
  const { pointEval } = useSyncExternalStore(
    store.subscribeXPoint,
    store.getPointSnapshot,
  );
  const concavityLabel = getConcavityLabel(pointEval.secondDerivative);

  return (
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
  );
});

const PointMetricCards = memo(function PointMetricCards({
  store,
  curveParams: _curveParams,
}: PointSubscriberProps) {
  const { pointEval } = useSyncExternalStore(
    store.subscribeXPoint,
    store.getPointSnapshot,
  );
  const concavityLabel = getConcavityLabel(pointEval.secondDerivative);

  return (
    <>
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
    </>
  );
});

interface CurveFormulaValueProps {
  store: CalculusInteractiveStore;
  formula: string;
}

const CurveFormulaValue = memo(function CurveFormulaValue({
  store,
  formula,
}: CurveFormulaValueProps) {
  const isThrottled = useSyncExternalStore(
    store.subscribeCurveDrag,
    store.getCurveThrottled,
  );

  return (
    <MemoMathFormula
      formula={formula}
      className="text-xs sm:text-sm"
      throttleMs={DYNAMIC_FORMULA_THROTTLE_MS}
      isThrottled={isThrottled}
    />
  );
});

const TangentFormulaValue = memo(function TangentFormulaValue({
  store,
  curveParams: _curveParams,
}: PointSubscriberProps) {
  const { tangent } = useSyncExternalStore(
    store.subscribeXPoint,
    store.getPointSnapshot,
  );
  const isThrottled = useSyncExternalStore(
    store.subscribeTangentDrag,
    store.getTangentThrottled,
  );

  return (
    <MemoMathFormula
      formula={tangent.equationLatex}
      className="text-xs sm:text-sm"
      throttleMs={DYNAMIC_FORMULA_THROTTLE_MS}
      isThrottled={isThrottled}
    />
  );
});

interface XPointParameterSliderProps {
  store: CalculusInteractiveStore;
  definition: ParameterDefinition;
  onChange: (value: number) => void;
}

const XPointParameterSlider = memo(function XPointParameterSlider({
  store,
  definition,
  onChange,
}: XPointParameterSliderProps) {
  const xPoint = useSyncExternalStore(store.subscribeXPoint, store.getXPoint);

  return (
    <MemoParameterSlider
      definition={definition}
      value={xPoint}
      onChange={onChange}
    />
  );
});

interface CalculusWorksheetExportBridgeProps {
  store: CalculusInteractiveStore;
  sharedParams: SharedCalculusParams;
  curveParams: CurveParams;
  integral: IntegralResult;
  functionLatex: string;
  derivativeLatex: string;
  onClose: () => void;
}

function CalculusWorksheetExportBridge({
  store,
  sharedParams,
  curveParams,
  integral,
  functionLatex,
  derivativeLatex,
  onClose,
}: CalculusWorksheetExportBridgeProps) {
  const { xPoint, pointEval, tangent } = useSyncExternalStore(
    store.subscribeXPoint,
    store.getPointSnapshot,
  );

  const exportPayload = useMemo(() => {
    const fullParams: CalculusParams = {
      ...sharedParams,
      xPoint,
    };
    const domain = resolveCalculusDomain({
      intervalStart: sharedParams.intervalStart,
      intervalEnd: sharedParams.intervalEnd,
      xPoint,
    });
    const samples = sampleCalculusCurve(curveParams, domain);
    const simulation: CalculusSimulationResult = {
      params: sanitizeCalculusParams(fullParams),
      domain,
      samples,
      tangent,
      integral,
      functionLatex,
      derivativeLatex,
    };
    return { fullParams, simulation };
  }, [sharedParams, curveParams, xPoint, tangent, integral, functionLatex, derivativeLatex]);

  return (
    <Suspense fallback={<WorksheetExportFallback onClose={onClose} />}>
      <LazyCalculusWorksheetExport
        params={exportPayload.fullParams}
        simulation={exportPayload.simulation}
        pointEval={pointEval}
        onClose={onClose}
      />
    </Suspense>
  );
}

export function CalculusSimulation() {
  const theme = useAppStore((state) => state.theme);
  const isFullscreen = useAppStore((state) => state.isFullscreen);
  const meta = getSimulationById('calculus');

  const [sharedParams, setSharedParams] = useState<SharedCalculusParams>(() => ({
    ...DEFAULT_SHARED_PARAMS,
  }));
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const activePresetIdRef = useRef<string | null>(DEFAULT_PRESET.id);
  activePresetIdRef.current = activePresetId;

  const interactiveStoreRef = useRef<CalculusInteractiveStore | null>(null);
  if (interactiveStoreRef.current === null) {
    interactiveStoreRef.current = new CalculusInteractiveStore(DEFAULT_PRESET.params);
  }
  const interactiveStore = interactiveStoreRef.current;

  const [showTangent, setShowTangent] = useState(true);
  const [showRiemann, setShowRiemann] = useState(true);
  const [showDerivative, setShowDerivative] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const {
    functionId,
    a,
    b,
    c,
    intervalStart,
    intervalEnd,
    riemannCount,
    riemannMethod,
  } = sharedParams;

  const curveParams = useMemo<CurveParams>(
    () => ({ functionId, a, b, c }),
    [functionId, a, b, c],
  );

  interactiveStore.syncCurveParams(curveParams);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleGlobalPointerEnd = () => {
      interactiveStore.clearDragging();
    };
    window.addEventListener('pointerup', handleGlobalPointerEnd, { passive: true });
    window.addEventListener('pointercancel', handleGlobalPointerEnd, { passive: true });
    return () => {
      window.removeEventListener('pointerup', handleGlobalPointerEnd);
      window.removeEventListener('pointercancel', handleGlobalPointerEnd);
    };
  }, [interactiveStore]);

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

  const handleCloseExport = useCallback(() => setIsExportOpen(false), []);

  const relativeErrorPercent = (integral.relativeError * 100).toFixed(2);
  const activeFunctionMeta = CALCULUS_FUNCTION_LABELS[functionId];

  const clearActivePresetIfNeeded = useCallback(() => {
    if (activePresetIdRef.current !== null) {
      activePresetIdRef.current = null;
      setActivePresetId(null);
    }
  }, []);

  const handleParamChange = useCallback(
    (key: SharedNumericCalculusParamKey, nextValue: number) => {
      clearActivePresetIfNeeded();
      setSharedParams((prev) =>
        Object.is(prev[key], nextValue)
          ? prev
          : {
              ...prev,
              [key]: nextValue,
            },
      );
    },
    [clearActivePresetIfNeeded],
  );

  const paramChangeHandlers = useMemo<Record<SharedNumericCalculusParamKey, (value: number) => void>>(
    () => ({
      a: (next) => handleParamChange('a', next),
      b: (next) => handleParamChange('b', next),
      c: (next) => handleParamChange('c', next),
      intervalStart: (next) => handleParamChange('intervalStart', next),
      intervalEnd: (next) => handleParamChange('intervalEnd', next),
      riemannCount: (next) => handleParamChange('riemannCount', next),
    }),
    [handleParamChange],
  );

  const handleChangeXPoint = useCallback(
    (nextX: number) => {
      if (Object.is(interactiveStore.getXPoint(), nextX)) {
        return;
      }
      clearActivePresetIfNeeded();
      interactiveStore.setXPoint(nextX);
    },
    [interactiveStore, clearActivePresetIfNeeded],
  );

  const handleSelectFunction = useCallback(
    (nextFunctionId: CalculusFunctionId) => {
      clearActivePresetIfNeeded();
      setSharedParams((prev) => ({
        ...prev,
        functionId: nextFunctionId,
      }));
    },
    [clearActivePresetIfNeeded],
  );

  const handleSelectRiemannMethod = useCallback(
    (nextRiemannMethod: RiemannMethod) => {
      clearActivePresetIfNeeded();
      setSharedParams((prev) => ({
        ...prev,
        riemannMethod: nextRiemannMethod,
      }));
    },
    [clearActivePresetIfNeeded],
  );

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const preset = CALCULUS_PRESETS.find((p) => p.id === presetId);
      if (!preset) {
        return;
      }
      const { xPoint: presetXPoint, ...sharedPresetParams } = preset.params;
      activePresetIdRef.current = preset.id;
      setActivePresetId(preset.id);
      setSharedParams(sharedPresetParams);
      interactiveStore.syncPreset(
        {
          functionId: sharedPresetParams.functionId,
          a: sharedPresetParams.a,
          b: sharedPresetParams.b,
          c: sharedPresetParams.c,
        },
        presetXPoint,
      );
    },
    [interactiveStore],
  );

  const handleSliderListPointerDownCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.target instanceof HTMLInputElement && event.target.type === 'range') {
        if (event.target.id === 'param-slider-xPoint') {
          interactiveStore.setTangentDragging(true);
        } else if (CURVE_SLIDER_IDS.has(event.target.id)) {
          interactiveStore.setCurveDragging(true);
        }
      }
    },
    [interactiveStore],
  );

  const handleSliderListPointerEndCapture = useCallback(() => {
    interactiveStore.clearDragging();
  }, [interactiveStore]);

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
                  const isActive = functionId === id;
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
        <CalculusCanvasSection
          store={interactiveStore}
          sharedParams={sharedParams}
          curveParams={curveParams}
          integral={integral}
          functionLatex={functionLatex}
          derivativeLatex={derivativeLatex}
          theme={theme}
          showTangent={showTangent}
          showRiemann={showRiemann}
          showDerivative={showDerivative}
          onChangeXPoint={handleChangeXPoint}
        />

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
                const isActive = riemannMethod === method.id;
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
            <VisualToggle
              checked={showTangent}
              onChange={setShowTangent}
              label="Mostra tangente"
              icon={TrendingUp}
              variant="pill"
            />
            <VisualToggle
              checked={showRiemann}
              onChange={setShowRiemann}
              label="Mostra area Riemann"
              icon={BarChart3}
              variant="pill"
            />
            <VisualToggle
              checked={showDerivative}
              onChange={setShowDerivative}
              label="Mostra curva f'(x)"
              icon={LineChart}
              variant="pill"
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

              <ConcavityBadge store={interactiveStore} curveParams={curveParams} />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <PointMetricCards store={interactiveStore} curveParams={curveParams} />
              <MetricCard
                label="Area Riemann"
                symbolLatex="S_n"
                value={integral.approximateArea.toFixed(2)}
                testId="metric-riemann-area"
              />
              <MetricCard
                label="Integrale esatto"
                symbolLatex="\int f"
                value={integral.exactArea.toFixed(2)}
                testId="metric-exact-integral"
              />
              <MetricCard
                label="Errore"
                symbolLatex="|E|"
                value={integral.absoluteError.toFixed(3)}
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
                <CurveFormulaValue store={interactiveStore} formula={functionLatex} />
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
                <CurveFormulaValue store={interactiveStore} formula={derivativeLatex} />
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
                <TangentFormulaValue store={interactiveStore} curveParams={curveParams} />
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

          <div
            className="flex flex-1 flex-col gap-3 overflow-y-auto p-4"
            onPointerDownCapture={handleSliderListPointerDownCapture}
            onPointerUpCapture={handleSliderListPointerEndCapture}
            onPointerCancelCapture={handleSliderListPointerEndCapture}
          >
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
                <MemoMathFormula formula={activeFunctionMeta.formulaLatex} className="text-xs" />
              </div>
              <p
                className="mt-1 text-[10px] leading-snug"
                style={{ color: 'var(--nb-text-muted)' }}
              >
                {activeFunctionMeta.description}
              </p>
            </div>

            {CALCULUS_PARAMETER_DEFS.map((def) => {
              if (def.id === 'xPoint') {
                return (
                  <XPointParameterSlider
                    key={def.id}
                    store={interactiveStore}
                    definition={def}
                    onChange={handleChangeXPoint}
                  />
                );
              }
              const key = def.id as SharedNumericCalculusParamKey;
              return (
                <MemoParameterSlider
                  key={def.id}
                  definition={def}
                  value={sharedParams[key]}
                  onChange={paramChangeHandlers[key]}
                />
              );
            })}
          </div>
        </aside>
      ) : null}

      {isExportOpen ? (
        <CalculusWorksheetExportBridge
          store={interactiveStore}
          sharedParams={sharedParams}
          curveParams={curveParams}
          integral={integral}
          functionLatex={functionLatex}
          derivativeLatex={derivativeLatex}
          onClose={handleCloseExport}
        />
      ) : null}
    </div>
  );
}
