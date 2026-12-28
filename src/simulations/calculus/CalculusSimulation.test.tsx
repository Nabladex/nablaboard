import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CalculusCanvas } from '../../components/canvas';
import { MemoizedMathFormula, type MathFormulaProps } from '../../components/common/MathFormula';
import {
  MemoizedParameterSlider,
  type ParameterSliderProps,
} from '../../components/controls/ParameterSlider';
import * as calculusBounds from '../../components/canvas/calculusBounds';
import * as viewportModule from '../../components/canvas/viewport';
import * as calculusEngine from '../../engine/calculus';
import { CALCULUS_PRESETS, simulateCalculus } from '../../engine/calculus';
import { useAppStore } from '../../store/useAppStore';
import * as katexLoader from '../../utils/katexLoader';
import { CalculusSimulation } from './CalculusSimulation';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAppStore.setState({ isFullscreen: false });
});

function createMockCanvasContext() {
  const clearRect = vi.fn();
  const setTransform = vi.fn();
  const ctx = {
    setTransform,
    clearRect,
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    setLineDash: vi.fn(),
    measureText: vi.fn(() => ({ width: 60 })),
    roundRect: vi.fn(),
    fillText: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, clearRect, setTransform };
}

function makeCanvasRect(width = 720, height = 400): DOMRect {
  return {
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

function parseNumber(text: string | null | undefined): number {
  if (!text) {
    return Number.NaN;
  }
  const match = text.match(/(-?[\d.]+)/);
  return match ? Number(match[1]) : Number.NaN;
}

describe('CalculusSimulation', () => {
  it('mounts cleanly with canvas, presets, Riemann controls, toggles, and live metrics', () => {
    render(<CalculusSimulation />);

    expect(screen.getByRole('heading', { name: 'Derivate e Integrali' })).toBeInTheDocument();
    const canvasSlider = screen.getByRole('slider', {
      name: 'Punto di tangenza x₀ sul grafico',
    });
    expect(canvasSlider).toBeInTheDocument();
    expect(canvasSlider).toHaveAttribute(
      'aria-description',
      expect.stringMatching(/Grafico interattivo di f\(x\)/i),
    );
    expect(
      screen.getByText(/Trascina il punto sulla curva per muovere la tangente/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Preset rapidi analisi' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Famiglia di funzioni' })).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Metodo di approssimazione di Riemann' }),
    ).toBeInTheDocument();

    expect(screen.getByTestId('metric-fx0')).toBeInTheDocument();
    expect(screen.getByTestId('metric-dfx0')).toBeInTheDocument();
    expect(screen.getByTestId('metric-concavity')).toBeInTheDocument();
    expect(screen.getByTestId('metric-riemann-area')).toBeInTheDocument();
    expect(screen.getByTestId('metric-exact-integral')).toBeInTheDocument();
    expect(screen.getByTestId('metric-integral-error')).toBeInTheDocument();
  });

  it('updates exact integral to ~4.00 when selecting the sine net area preset', () => {
    render(<CalculusSimulation />);

    fireEvent.click(screen.getByRole('button', { name: /Sinusoide: area netta su \[0, π\]/i }));
    const exactValue = parseNumber(screen.getByTestId('metric-exact-integral').textContent);
    expect(exactValue).toBeCloseTo(4, 2);
  });

  it('switches Riemann method and function family without errors', () => {
    render(<CalculusSimulation />);

    const trapezoidBtn = screen.getByRole('button', { name: 'Trapezi' });
    fireEvent.click(trapezoidBtn);
    expect(trapezoidBtn).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' }),
    ).toHaveAttribute('aria-description', expect.stringMatching(/partizioni di Riemann \(trapezi\)/i));

    const expBtn = screen.getByRole('button', { name: 'Esponenziale' });
    fireEvent.click(expBtn);
    expect(expBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('metric-exact-integral')).toBeInTheDocument();
  });

  it("toggles visual layer switches with sliding thumb alignment in pill variant", () => {
    render(<CalculusSimulation />);

    const tangentToggle = screen.getByRole('switch', { name: /Mostra tangente/i });
    const riemannToggle = screen.getByRole('switch', { name: /Mostra area Riemann/i });
    const derivativeToggle = screen.getByRole('switch', { name: /Mostra curva f'\(x\)/i });

    const getTrack = (toggle: HTMLElement) => {
      const track = toggle.querySelector('span[aria-hidden="true"]');
      expect(track).toBeInstanceOf(HTMLElement);
      return track as HTMLElement;
    };

    expect(tangentToggle).toHaveAttribute('aria-checked', 'true');
    expect(tangentToggle).toHaveClass('rounded-full');
    expect(getTrack(tangentToggle).style.justifyContent).toBe('flex-end');

    expect(riemannToggle).toHaveAttribute('aria-checked', 'true');
    expect(riemannToggle).toHaveClass('rounded-full');
    expect(getTrack(riemannToggle).style.justifyContent).toBe('flex-end');

    expect(derivativeToggle).toHaveAttribute('aria-checked', 'false');
    expect(derivativeToggle).toHaveClass('rounded-full');
    expect(getTrack(derivativeToggle).style.justifyContent).toBe('flex-start');

    fireEvent.click(derivativeToggle);
    expect(derivativeToggle).toHaveAttribute('aria-checked', 'true');
    expect(getTrack(derivativeToggle).style.justifyContent).toBe('flex-end');

    fireEvent.click(derivativeToggle);
    expect(derivativeToggle).toHaveAttribute('aria-checked', 'false');
    expect(getTrack(derivativeToggle).style.justifyContent).toBe('flex-start');

    fireEvent.click(tangentToggle);
    expect(tangentToggle).toHaveAttribute('aria-checked', 'false');
    expect(getTrack(tangentToggle).style.justifyContent).toBe('flex-start');
  });

  it('adjusts tangent point x₀ with keyboard arrows in fullscreen mode when right panel is hidden', () => {
    useAppStore.setState({ isFullscreen: true });
    render(<CalculusSimulation />);

    // Right control panel is hidden in fullscreen mode
    expect(screen.queryByRole('complementary', { name: 'Pannello controlli simulazione' })).toBeNull();

    const canvasSlider = screen.getByRole('slider', {
      name: 'Punto di tangenza x₀ sul grafico',
    });
    expect(canvasSlider).toHaveAttribute('tabindex', '0');
    expect(canvasSlider).toHaveAttribute('aria-valuenow', '2');

    fireEvent.keyDown(canvasSlider, { key: 'ArrowRight' });
    expect(canvasSlider).toHaveAttribute('aria-valuenow', '2.1');
    expect(canvasSlider).toHaveAttribute('aria-valuetext', expect.stringContaining('x₀ = 2.10'));

    fireEvent.keyDown(canvasSlider, { key: 'PageDown' });
    expect(canvasSlider).toHaveAttribute('aria-valuenow', '1.1');

    fireEvent.keyDown(canvasSlider, { key: 'Home' });
    expect(canvasSlider).toHaveAttribute('aria-valuenow', '-5');

    fireEvent.keyDown(canvasSlider, { key: 'End' });
    expect(canvasSlider).toHaveAttribute('aria-valuenow', '5');
  });

  it('coalesces 100 synthetic pointermove events per rAF without reallocating the canvas buffer or re-reading layout/styles', () => {
    const { ctx, clearRect, setTransform } = createMockCanvasContext();
    const { ctx: staticCtx } = createMockCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return this.getAttribute('aria-hidden') === 'true' ? staticCtx : ctx;
    });
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');

    render(<CalculusSimulation />);
    const canvas = screen.getByRole('slider', {
      name: 'Punto di tangenza x₀ sul grafico',
    }) as HTMLCanvasElement;

    const getBoundingClientRectSpy = vi
      .spyOn(canvas, 'getBoundingClientRect')
      .mockReturnValue(makeCanvasRect(720, 400));

    let widthAssignments = 0;
    let heightAssignments = 0;
    const origWidthDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')!;
    const origHeightDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'height')!;

    Object.defineProperty(canvas, 'width', {
      configurable: true,
      get() {
        return origWidthDesc.get!.call(this);
      },
      set(val: number) {
        widthAssignments += 1;
        origWidthDesc.set!.call(this, val);
      },
    });
    Object.defineProperty(canvas, 'height', {
      configurable: true,
      get() {
        return origHeightDesc.get!.call(this);
      },
      set(val: number) {
        heightAssignments += 1;
        origHeightDesc.set!.call(this, val);
      },
    });

    // Clear initial mount counts so we measure only the drag sequence
    clearRect.mockClear();
    setTransform.mockClear();
    getBoundingClientRectSpy.mockClear();
    getComputedStyleSpy.mockClear();
    widthAssignments = 0;
    heightAssignments = 0;

    const rafQueue: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 200 });

    // Dispatch 100 pointermove events within a single animation frame
    for (let i = 1; i <= 100; i += 1) {
      fireEvent.pointerMove(canvas, {
        pointerId: 1,
        clientX: 100 + i * 5,
        clientY: 200,
      });
    }

    // All 100 pointermove events must coalesce into a single rAF callback
    expect(rafSpy).toHaveBeenCalledTimes(1);

    act(() => {
      while (rafQueue.length > 0) {
        const cb = rafQueue.shift()!;
        cb(16);
      }
    });

    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 600, clientY: 200 });

    // Zero backing-store reallocations during drag when dimensions are unchanged
    expect(widthAssignments).toBe(0);
    expect(heightAssignments).toBe(0);
    // Bounds cached once on pointerDown instead of 101 times
    expect(getBoundingClientRectSpy).toHaveBeenCalledTimes(1);
    // Palette memoized by theme instead of reading getComputedStyle on every redraw
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(0);
    // Only 3 redraws total (pointerDown, single coalesced frame, pointerUp) instead of 102
    expect(clearRect).toHaveBeenCalledTimes(3);
    expect(setTransform).toHaveBeenCalledTimes(3);
    // Final x₀ reflects the last pointer position (clientX = 600)
    expect(Number(canvas.getAttribute('aria-valuenow'))).toBeGreaterThan(2);
  });

  it('coalesces onChangeXPoint calls and deduplicates unchanged snapped xPoint values', () => {
    const onChangeXPoint = vi.fn();
    const baseSimulation = simulateCalculus(CALCULUS_PRESETS[0].params);
    const midX = Number(((baseSimulation.domain[0] + baseSimulation.domain[1]) / 2).toFixed(1));
    const simulation = simulateCalculus({ ...CALCULUS_PRESETS[0].params, xPoint: midX });

    render(
      <CalculusCanvas
        simulation={simulation}
        theme="paper"
        minXPoint={-5}
        maxXPoint={5}
        xPointStep={0.1}
        onChangeXPoint={onChangeXPoint}
      />,
    );

    const canvas = screen.getByRole('slider', {
      name: 'Punto di tangenza x₀ sul grafico',
    }) as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(makeCanvasRect(720, 400));

    const rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    // Pointer down at the center (x = 0, already equal to initial xPoint) should not emit
    // Margins are left=48, right=24 on width=720 => plotWidth=648, center px = 48 + 324 = 372
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 372, clientY: 200 });
    expect(onChangeXPoint).not.toHaveBeenCalled();

    // Burst of 20 moves within one frame emits only once with the latest snapped xPoint
    for (let i = 1; i <= 20; i += 1) {
      fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 372 + i * 4, clientY: 200 });
    }
    expect(onChangeXPoint).not.toHaveBeenCalled();

    act(() => {
      const cb = rafQueue.shift()!;
      cb(16);
    });
    expect(onChangeXPoint).toHaveBeenCalledTimes(1);
    const emittedValue = onChangeXPoint.mock.calls[0][0];

    // Another move that snaps to the exact same xPoint should be deduplicated
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 372 + 20 * 4 + 0.1, clientY: 200 });
    act(() => {
      const cb = rafQueue.shift()!;
      cb(32);
    });
    expect(onChangeXPoint).toHaveBeenCalledTimes(1);
    expect(onChangeXPoint).toHaveBeenLastCalledWith(emittedValue);

    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 372 + 20 * 4, clientY: 200 });
  });

  it('preserves active preset on no-op drags and flushes fast flicks on pointerup', () => {
    render(<CalculusSimulation />);
    const canvas = screen.getByRole('slider', {
      name: 'Punto di tangenza x₀ sul grafico',
    }) as HTMLCanvasElement;
    const getBoundingClientRectSpy = vi
      .spyOn(canvas, 'getBoundingClientRect')
      .mockReturnValue(makeCanvasRect(720, 400));

    const defaultPresetBtn = screen.getByRole('button', {
      name: CALCULUS_PRESETS[0].label,
    });
    expect(defaultPresetBtn).toHaveAttribute('aria-pressed', 'true');

    const rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    // Default preset has domain [-5, 5], xPoint = 2 => px = 48 + ((2 - (-5)) / 10) * 648 = 501.6
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 501.6, clientY: 200 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 501.8, clientY: 200 });
    act(() => {
      const cb = rafQueue.shift()!;
      cb(16);
    });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 501.8, clientY: 200 });

    // No-op drag that snapped to the same xPoint = 2 must not clear active preset
    expect(defaultPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(canvas).toHaveAttribute('aria-valuenow', '2');

    // Fast flick: pointerMove queued in rAF, then pointerUp before rAF fires
    getBoundingClientRectSpy.mockClear();
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 501.6, clientY: 200 });
    expect(getBoundingClientRectSpy).toHaveBeenCalledTimes(1);

    // Scroll invalidates cached rect during drag
    fireEvent(window, new Event('scroll'));

    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 200, clientY: 200 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 200, clientY: 200 });

    expect(cancelRafSpy).toHaveBeenCalled();
    // Rect was re-read once after scroll invalidation
    expect(getBoundingClientRectSpy).toHaveBeenCalledTimes(2);
    // Final x₀ from the queued move was flushed before ending drag
    expect(Number(canvas.getAttribute('aria-valuenow'))).toBeLessThan(0);
    expect(defaultPresetBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('falls back to synchronous drag updates when requestAnimationFrame is unavailable', () => {
    const origRaf = window.requestAnimationFrame;
    // @ts-expect-error testing missing rAF fallback
    window.requestAnimationFrame = undefined;

    try {
      render(<CalculusSimulation />);
      const canvas = screen.getByRole('slider', {
        name: 'Punto di tangenza x₀ sul grafico',
      }) as HTMLCanvasElement;
      vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(makeCanvasRect(720, 400));

      fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 501.6, clientY: 200 });
      fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 200, clientY: 200 });
      expect(Number(canvas.getAttribute('aria-valuenow'))).toBeLessThan(0);
      fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 200, clientY: 200 });
    } finally {
      window.requestAnimationFrame = origRaf;
    }
  });

  it('skips curve sampling, Riemann integration, LaTeX formatting, and base Y-bounds scan during in-domain xPoint updates', () => {
    const sampleSpy = vi.spyOn(calculusEngine, 'sampleCalculusCurve');
    const riemannSpy = vi.spyOn(calculusEngine, 'computeRiemannIntegral');
    const latexSpy = vi.spyOn(calculusEngine, 'formatCalculusLatex');
    const evalSpy = vi.spyOn(calculusEngine, 'evaluateCalculusFunction');
    const baseScanSpy = vi.spyOn(calculusBounds, 'computeBaseYExtrema');
    const createViewportSpy = vi.spyOn(viewportModule, 'createViewport');

    render(<CalculusSimulation />);

    // Configure riemannCount = 100 (default preset already uses midpoint and [0, 3])
    const riemannSlider = screen.getByRole('slider', { name: /Suddivisioni Riemann/i });
    fireEvent.change(riemannSlider, { target: { value: '100' } });

    const xPointInput = screen.getByRole('spinbutton', { name: /Punto di tangenza/i });
    // Anchor range for default preset is [min(0, 3, -2), max(0, 3, 2)] = [-2, 3].
    // Focus the numeric input so ParameterSlider preserves full precision while sweeping [0, 3].
    fireEvent.focus(xPointInput);
    fireEvent.change(xPointInput, { target: { value: '0' } });

    sampleSpy.mockClear();
    riemannSpy.mockClear();
    latexSpy.mockClear();
    evalSpy.mockClear();
    baseScanSpy.mockClear();
    createViewportSpy.mockClear();

    const t0 = performance.now();
    for (let i = 1; i <= 100; i += 1) {
      const nextX = Number(((i * 3) / 100).toFixed(4));
      fireEvent.change(xPointInput, { target: { value: String(nextX) } });
    }
    const splitElapsedMs = performance.now() - t0;

    // Zero calls to expensive stages during 100 in-domain xPoint updates
    expect(sampleSpy).toHaveBeenCalledTimes(0);
    expect(riemannSpy).toHaveBeenCalledTimes(0);
    expect(latexSpy).toHaveBeenCalledTimes(0);
    expect(baseScanSpy).toHaveBeenCalledTimes(0);
    expect(createViewportSpy).toHaveBeenCalledTimes(0);
    // Exactly one point evaluation per xPoint update (no duplicate evaluation)
    expect(evalSpy).toHaveBeenCalledTimes(100);

    // Live metrics at xPoint = 3 for default parabola f(x) = 0.5x^2 - x:
    // f(3) = 1.50, f'(3) = 2.00, f''(3) = 1.00
    expect(screen.getByTestId('metric-fx0').textContent).toBe('1.50');
    expect(screen.getByTestId('metric-dfx0').textContent).toBe('2.00');
    expect(splitElapsedMs).toBeGreaterThanOrEqual(0);
  });

  it('expands domain, resamples 240 curve points, and recomputes viewport when xPoint moves past the anchor range', () => {
    const sampleSpy = vi.spyOn(calculusEngine, 'sampleCalculusCurve');
    const riemannSpy = vi.spyOn(calculusEngine, 'computeRiemannIntegral');
    const latexSpy = vi.spyOn(calculusEngine, 'formatCalculusLatex');
    const baseScanSpy = vi.spyOn(calculusBounds, 'computeBaseYExtrema');
    const createViewportSpy = vi.spyOn(viewportModule, 'createViewport');

    render(<CalculusSimulation />);

    const xPointInput = screen.getByRole('spinbutton', { name: /Punto di tangenza/i });
    sampleSpy.mockClear();
    riemannSpy.mockClear();
    latexSpy.mockClear();
    baseScanSpy.mockClear();
    createViewportSpy.mockClear();

    // Move xPoint outside anchor range [-2, 3] to xPoint = 4.5
    fireEvent.change(xPointInput, { target: { value: '4.5' } });

    const expected = simulateCalculus({
      ...CALCULUS_PRESETS[0].params,
      xPoint: 4.5,
    });

    expect(sampleSpy).toHaveBeenCalledTimes(1);
    expect(sampleSpy.mock.results[0].value).toHaveLength(240);
    expect(sampleSpy.mock.results[0].value).toEqual(expected.samples);
    expect(baseScanSpy).toHaveBeenCalledTimes(1);
    expect(createViewportSpy).toHaveBeenCalledTimes(1);
    // Riemann integral and LaTeX still do not depend on xPoint
    expect(riemannSpy).toHaveBeenCalledTimes(0);
    expect(latexSpy).toHaveBeenCalledTimes(0);

    const lastViewport = createViewportSpy.mock.results[0].value as viewportModule.Viewport;
    const expectedYBounds = calculusBounds.computeYBounds(expected, false);
    expect(lastViewport.bounds.minX).toBe(expected.domain[0]);
    expect(lastViewport.bounds.maxX).toBe(expected.domain[1]);
    expect(lastViewport.bounds.minY).toBeCloseTo(expectedYBounds.minY, 10);
    expect(lastViewport.bounds.maxY).toBeCloseTo(expectedYBounds.maxY, 10);
  });

  it('microbenchmark: split memoized stage path outperforms monolithic simulateCalculus + computeYBounds across 100 drag steps at riemannCount = 100', () => {
    const baseParams: calculusEngine.CalculusParams = {
      ...CALCULUS_PRESETS[0].params,
      riemannCount: 100,
      riemannMethod: 'midpoint',
    };
    const steps = Array.from({ length: 100 }, (_, i) => ((i + 1) * 3) / 100);

    // Warm up both paths
    const warmSim = simulateCalculus(baseParams);
    calculusBounds.computeYBounds(warmSim, false);

    // Baseline monolithic path: simulateCalculus + duplicate evaluateCalculusFunction + computeYBounds + createViewport
    const tBaseStart = performance.now();
    for (const nextX of steps) {
      const p = { ...baseParams, xPoint: nextX };
      const sim = simulateCalculus(p);
      calculusEngine.evaluateCalculusFunction(p, nextX);
      const { minY, maxY } = calculusBounds.computeYBounds(sim, false);
      viewportModule.createViewport(
        720,
        400,
        { minX: sim.domain[0], maxX: sim.domain[1], minY, maxY },
        { top: 24, right: 24, bottom: 38, left: 48 },
        false,
      );
    }
    const monolithicMs = performance.now() - tBaseStart;

    // Split memoized path: resolveCalculusDomain + single evaluateCalculusFunction + computeTangentLineFromEvaluation + O(1) finalizeYBounds
    const cachedDomain = calculusEngine.resolveCalculusDomain(baseParams);
    const cachedSamples = calculusEngine.sampleCalculusCurve(baseParams, cachedDomain);
    const cachedIntegral = calculusEngine.computeRiemannIntegral(baseParams);
    const cachedBaseExtrema = calculusBounds.computeBaseYExtrema(
      cachedSamples,
      cachedIntegral.partitions,
      false,
    );
    const cachedBounds = calculusBounds.finalizeYBounds(cachedBaseExtrema, warmSim.tangent.y0);
    let cachedViewport = viewportModule.createViewport(
      720,
      400,
      {
        minX: cachedDomain[0],
        maxX: cachedDomain[1],
        minY: cachedBounds.minY,
        maxY: cachedBounds.maxY,
      },
      { top: 24, right: 24, bottom: 38, left: 48 },
      false,
    );

    const tSplitStart = performance.now();
    let prevMinX = cachedDomain[0];
    let prevMaxX = cachedDomain[1];
    let prevMinY = cachedBounds.minY;
    let prevMaxY = cachedBounds.maxY;
    for (const nextX of steps) {
      const [dMin, dMax] = calculusEngine.resolveCalculusDomain({
        intervalStart: baseParams.intervalStart,
        intervalEnd: baseParams.intervalEnd,
        xPoint: nextX,
      });
      const evaluation = calculusEngine.evaluateCalculusFunction(baseParams, nextX);
      const tangent = calculusEngine.computeTangentLineFromEvaluation(evaluation);
      const { minY, maxY } = calculusBounds.finalizeYBounds(cachedBaseExtrema, tangent.y0);
      if (dMin !== prevMinX || dMax !== prevMaxX || minY !== prevMinY || maxY !== prevMaxY) {
        cachedViewport = viewportModule.createViewport(
          720,
          400,
          { minX: dMin, maxX: dMax, minY, maxY },
          { top: 24, right: 24, bottom: 38, left: 48 },
          false,
        );
        prevMinX = dMin;
        prevMaxX = dMax;
        prevMinY = minY;
        prevMaxY = maxY;
      }
    }
    const splitMs = performance.now() - tSplitStart;

    expect(cachedViewport.bounds.minX).toBe(cachedDomain[0]);
    expect(splitMs).toBeLessThan(monolithicMs);
  });

  it('lazy-loads WorksheetExportModal on demand and closes cleanly via Escape', async () => {
    render(<CalculusSimulation />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const exportBtn = screen.getByRole('button', { name: /Esporta Scheda/i });
    exportBtn.focus();
    fireEvent.click(exportBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Scheda Esercizi — Derivate e Integrali')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(exportBtn);
  });

  it('React Profiler regression: 54 xPoint pointer drag frames isolate renders and throttle KaTeX with exact final tangent LaTeX', async () => {
    vi.useFakeTimers();
    try {
      const loadedKatex = await katexLoader.loadKatex();

      const sliderRendersById = new Map<string, number>();
      const origSliderFn = (
        MemoizedParameterSlider as unknown as { type: (props: ParameterSliderProps) => unknown }
      ).type;
      vi.spyOn(
        MemoizedParameterSlider as unknown as { type: (props: ParameterSliderProps) => unknown },
        'type',
      ).mockImplementation((props: ParameterSliderProps) => {
        sliderRendersById.set(
          props.definition.id,
          (sliderRendersById.get(props.definition.id) ?? 0) + 1,
        );
        return origSliderFn(props);
      });

      let nonTangentMathRenders = 0;
      const origMathFn = (
        MemoizedMathFormula as unknown as { type: (props: MathFormulaProps) => unknown }
      ).type;
      vi.spyOn(
        MemoizedMathFormula as unknown as { type: (props: MathFormulaProps) => unknown },
        'type',
      ).mockImplementation((props: MathFormulaProps) => {
        // Tangent formula always starts with "y = " (tangent line equation); all other 16 formulas do not
        if (!props.formula.startsWith('y = ')) {
          nonTangentMathRenders += 1;
        }
        return origMathFn(props);
      });

      const katexSpy = vi.spyOn(loadedKatex, 'renderToString');

      let commitCount = 0;
      render(
        <Profiler
          id="calculus-xpoint-drag"
          onRender={() => {
            commitCount += 1;
          }}
        >
          <CalculusSimulation />
        </Profiler>,
      );

      const canvas = screen.getByRole('slider', {
        name: 'Punto di tangenza x₀ sul grafico',
      }) as HTMLCanvasElement;
      vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(makeCanvasRect(720, 400));

      const rafQueue: FrameRequestCallback[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

      // Reset all counters after initial mount
      commitCount = 0;
      sliderRendersById.clear();
      nonTangentMathRenders = 0;
      katexSpy.mockClear();

      // Default domain is [-3.25, 4.25] (span 7.5), plotLeft=48, plotWidth=648
      // Sweep 54 distinct xPoint positions inside the anchor range [-2, 3]
      const xToClientX = (x: number) => 48 + ((x - -3.25) / 7.5) * 648;
      const targetXs = Array.from({ length: 54 }, (_, i) => Number((-2 + i * 0.1).toFixed(1)));
      // Ensure frame 0 differs from initial xPoint = 2
      expect(targetXs[0]).toBe(-2);
      expect(targetXs[targetXs.length - 1]).toBe(3.3);

      // Frame 1: pointerDown at targetXs[0]
      fireEvent.pointerDown(canvas, {
        pointerId: 1,
        clientX: xToClientX(targetXs[0]),
        clientY: 200,
      });

      // Frames 2..54: 53 rAF-coalesced pointerMove frames at 60Hz (~16.67ms each)
      for (let i = 1; i < targetXs.length; i += 1) {
        act(() => {
          vi.advanceTimersByTime(16);
        });
        fireEvent.pointerMove(canvas, {
          pointerId: 1,
          clientX: xToClientX(targetXs[i]),
          clientY: 200,
        });
        act(() => {
          const cb = rafQueue.shift();
          if (cb) {
            cb(i * 16.67);
          }
        });
      }

      const katexCallsDuringActiveDrag = katexSpy.mock.calls.length;

      // Release pointer: must flush exact final tangent LaTeX immediately
      const finalX = targetXs[targetXs.length - 1];
      fireEvent.pointerUp(canvas, {
        pointerId: 1,
        clientX: xToClientX(finalX),
        clientY: 200,
      });

      const expectedFinalX = Number(canvas.getAttribute('aria-valuenow'));
      const expectedEval = calculusEngine.evaluateCalculusFunction(
        { ...CALCULUS_PRESETS[0].params, xPoint: expectedFinalX },
        expectedFinalX,
      );
      const expectedTangent = calculusEngine.computeTangentLineFromEvaluation(expectedEval);

      // Acceptance criteria assertions:
      expect(commitCount).toBeLessThanOrEqual(55);
      expect(sliderRendersById.get('xPoint') ?? 0).toBeLessThanOrEqual(55);
      expect(sliderRendersById.get('xPoint') ?? 0).toBeGreaterThanOrEqual(50);

      for (const nonXPointKey of ['a', 'b', 'c', 'intervalStart', 'intervalEnd', 'riemannCount']) {
        expect(sliderRendersById.get(nonXPointKey) ?? 0).toBe(0);
      }

      expect(nonTangentMathRenders).toBe(0);
      expect(katexCallsDuringActiveDrag).toBeLessThanOrEqual(10);
      expect(katexSpy).toHaveBeenLastCalledWith(
        expectedTangent.equationLatex,
        expect.any(Object),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('React Profiler regression: 60 a-slider ticks record at most 60 commits and 0 unrelated ParameterSlider renders', () => {
    const sliderRendersById = new Map<string, number>();
    const origSliderFn = (
      MemoizedParameterSlider as unknown as { type: (props: ParameterSliderProps) => unknown }
    ).type;
    vi.spyOn(
      MemoizedParameterSlider as unknown as { type: (props: ParameterSliderProps) => unknown },
      'type',
    ).mockImplementation((props: ParameterSliderProps) => {
      sliderRendersById.set(
        props.definition.id,
        (sliderRendersById.get(props.definition.id) ?? 0) + 1,
      );
      return origSliderFn(props);
    });

    let commitCount = 0;
    render(
      <Profiler
        id="calculus-a-slider"
        onRender={() => {
          commitCount += 1;
        }}
      >
        <CalculusSimulation />
      </Profiler>,
    );

    const aSlider = screen.getByRole('slider', { name: 'Parametro a' });

    // Reset counters after mount
    commitCount = 0;
    sliderRendersById.clear();

    for (let i = 1; i <= 60; i += 1) {
      const nextA = Number((-3 + i * 0.1).toFixed(1));
      fireEvent.change(aSlider, { target: { value: String(nextA) } });
    }

    expect(commitCount).toBeLessThanOrEqual(60);
    expect(sliderRendersById.get('a') ?? 0).toBeLessThanOrEqual(60);
    expect(sliderRendersById.get('a') ?? 0).toBeGreaterThanOrEqual(59);

    for (const unrelatedKey of ['b', 'c', 'xPoint', 'intervalStart', 'intervalEnd', 'riemannCount']) {
      expect(sliderRendersById.get(unrelatedKey) ?? 0).toBe(0);
    }
  });

  it('synchronizes isolated xPoint on preset selection and exports the latest dragged xPoint to the worksheet', async () => {
    render(<CalculusSimulation />);

    const xPointSlider = screen.getByRole('slider', { name: 'Punto di tangenza' });
    fireEvent.change(xPointSlider, { target: { value: '1.5' } });
    expect(screen.getByTestId('metric-fx0').textContent).toBe(
      calculusEngine
        .evaluateCalculusFunction({ ...CALCULUS_PRESETS[0].params, xPoint: 1.5 }, 1.5)
        .y.toFixed(2),
    );

    // Open worksheet export and verify it reads the dragged xPoint = 1.5
    fireEvent.click(screen.getByRole('button', { name: /Esporta Scheda/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('1.5');
    fireEvent.keyDown(window, { key: 'Escape' });

    // Select a different preset and verify isolated xPoint synchronizes to the preset's xPoint
    const sinePreset = CALCULUS_PRESETS.find((p) => p.id === 'sine-net-area')!;
    fireEvent.click(screen.getByRole('button', { name: sinePreset.label }));
    expect(
      screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' }),
    ).toHaveAttribute('aria-valuenow', String(sinePreset.params.xPoint));
  });
});
