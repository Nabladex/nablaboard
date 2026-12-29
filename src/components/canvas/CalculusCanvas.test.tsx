import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CALCULUS_PRESETS,
  computeTangentLine,
  simulateCalculus,
  type CalculusParams,
  type CalculusSimulationResult,
} from '../../engine/calculus';
import * as calculusBounds from './calculusBounds';
import * as viewportModule from './viewport';
import { CalculusCanvas } from './CalculusCanvas';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeSimulation(overrides: Partial<CalculusParams> = {}) {
  const base = CALCULUS_PRESETS[0].params;
  return simulateCalculus({ ...base, ...overrides });
}

describe('CalculusCanvas keyboard accessibility', () => {
  it('exposes focusable ARIA slider semantics with x₀ and f\'(x₀) in aria-valuetext', () => {
    const simulation = makeSimulation({ xPoint: 2 });
    const onChangeXPoint = vi.fn();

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

    const slider = screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' });
    expect(slider).toHaveAttribute('tabindex', '0');
    expect(slider).toHaveAttribute('aria-valuemin', '-5');
    expect(slider).toHaveAttribute('aria-valuemax', '5');
    expect(slider).toHaveAttribute('aria-valuenow', '2');
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      `x₀ = 2.00, f'(x₀) = ${simulation.tangent.slope.toFixed(2)}`,
    );
    expect(slider).toHaveAttribute(
      'aria-description',
      expect.stringMatching(/Grafico interattivo di f\(x\).*partizioni di Riemann/i),
    );
    const describedById = slider.getAttribute('aria-describedby');
    expect(describedById).toBeTruthy();
    const summaryEl = document.getElementById(describedById!);
    expect(summaryEl).not.toBeNull();
    expect(summaryEl).toHaveClass('sr-only');
    expect(summaryEl).not.toHaveAttribute('aria-live');
    expect(summaryEl!.textContent).toContain(`f(x₀) = ${simulation.tangent.y0.toFixed(2)}`);
    expect(summaryEl!.textContent).toContain(
      `integrale esatto = ${simulation.integral.exactArea.toFixed(2)}`,
    );
  });

  it('handles Arrow, PageUp/PageDown, and Home/End keys with clamping and preventDefault', () => {
    const onChangeXPoint = vi.fn();
    const { rerender } = render(
      <CalculusCanvas
        simulation={makeSimulation({ xPoint: 0.2 })}
        theme="paper"
        minXPoint={-5}
        maxXPoint={5}
        xPointStep={0.1}
        onChangeXPoint={onChangeXPoint}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' });

    // ArrowRight (+0.1) avoids floating-point drift (0.2 + 0.1 === 0.3)
    const rightEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    slider.dispatchEvent(rightEvent);
    expect(rightEvent.defaultPrevented).toBe(true);
    expect(onChangeXPoint).toHaveBeenLastCalledWith(0.3);

    // ArrowUp (+0.1)
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    expect(onChangeXPoint).toHaveBeenLastCalledWith(0.3);

    // ArrowLeft (-0.1)
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(onChangeXPoint).toHaveBeenLastCalledWith(0.1);

    // ArrowDown (-0.1)
    fireEvent.keyDown(slider, { key: 'ArrowDown' });
    expect(onChangeXPoint).toHaveBeenLastCalledWith(0.1);

    // PageUp (+1.0)
    fireEvent.keyDown(slider, { key: 'PageUp' });
    expect(onChangeXPoint).toHaveBeenLastCalledWith(1.2);

    // PageDown (-1.0)
    fireEvent.keyDown(slider, { key: 'PageDown' });
    expect(onChangeXPoint).toHaveBeenLastCalledWith(-0.8);

    // Home (min bound)
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(onChangeXPoint).toHaveBeenLastCalledWith(-5);

    // End (max bound)
    fireEvent.keyDown(slider, { key: 'End' });
    expect(onChangeXPoint).toHaveBeenLastCalledWith(5);

    // Clamping at upper bound does not exceed maxXPoint
    onChangeXPoint.mockClear();
    rerender(
      <CalculusCanvas
        simulation={makeSimulation({ xPoint: 4.9 })}
        theme="paper"
        minXPoint={-5}
        maxXPoint={5}
        xPointStep={0.1}
        onChangeXPoint={onChangeXPoint}
      />,
    );
    fireEvent.keyDown(slider, { key: 'PageUp' });
    expect(onChangeXPoint).toHaveBeenCalledWith(5);

    // Ignores modified shortcuts and unhandled keys
    onChangeXPoint.mockClear();
    const altLeft = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    slider.dispatchEvent(altLeft);
    expect(altLeft.defaultPrevented).toBe(false);
    expect(onChangeXPoint).not.toHaveBeenCalled();

    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    slider.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(false);
  });

  it('falls back to non-focusable role="img" when onChangeXPoint is omitted', () => {
    render(<CalculusCanvas simulation={makeSimulation()} theme="chalkboard" />);

    const canvas = screen.getByRole('img', { name: /Grafico interattivo di f\(x\)/i });
    expect(canvas).not.toHaveAttribute('tabindex');
    expect(canvas).not.toHaveAttribute('aria-valuenow');
  });
});

describe('CalculusCanvas split Y-bounds and viewport memoization', () => {
  it('matches monolithic computeYBounds across presets, showDerivative toggles, MAX_ABS clamping, and y0 spikes', () => {
    for (const preset of CALCULUS_PRESETS) {
      const sim = simulateCalculus(preset.params);
      for (const showDerivative of [false, true]) {
        const base = calculusBounds.computeBaseYExtrema(
          sim.samples,
          sim.integral.partitions,
          showDerivative,
        );
        const merged = calculusBounds.finalizeYBounds(base, sim.tangent.y0);
        const full = calculusBounds.computeYBounds(sim, showDerivative);
        expect(merged).toEqual(full);
      }
    }

    // Extreme tangent.y0 is clamped to MAX_ABS = 40
    const clamped = calculusBounds.finalizeYBounds({ rawMin: -2, rawMax: 3 }, 120);
    expect(clamped.maxY).toBeCloseTo(40 + (40 - -2) * 0.14, 10);

    // Narrow span (< 2) expands to mid +/- 1.5 before 14% padding
    const narrow = calculusBounds.finalizeYBounds({ rawMin: 0, rawMax: 0.5 }, 0.25);
    expect(narrow.minY).toBeCloseTo(0.25 - 1.5 - 3 * 0.14, 10);
    expect(narrow.maxY).toBeCloseTo(0.25 + 1.5 + 3 * 0.14, 10);

    // tangent.y0 exceeding base extrema expands vertical bounds
    const base = { rawMin: -1, rawMax: 2 };
    const normal = calculusBounds.finalizeYBounds(base, 1);
    const expanded = calculusBounds.finalizeYBounds(base, 8);
    expect(expanded.maxY).toBeGreaterThan(normal.maxY);
  });

  it('skips base extrema scan and viewport rebuild when only tangent changes within base vertical bounds', () => {
    const baseScanSpy = vi.spyOn(calculusBounds, 'computeBaseYExtrema');
    const createViewportSpy = vi.spyOn(viewportModule, 'createViewport');

    const initialSim = makeSimulation({ xPoint: 0.5 });
    const { rerender } = render(
      <CalculusCanvas
        simulation={initialSim}
        theme="paper"
        minXPoint={-5}
        maxXPoint={5}
        xPointStep={0.1}
      />,
    );

    baseScanSpy.mockClear();
    createViewportSpy.mockClear();

    // Update only tangent while keeping samples, integral, and domain references stable
    const nextParams = { ...initialSim.params, xPoint: 2.2 };
    const updatedSim: CalculusSimulationResult = {
      ...initialSim,
      params: nextParams,
      tangent: computeTangentLine(nextParams),
    };

    rerender(
      <CalculusCanvas
        simulation={updatedSim}
        theme="paper"
        minXPoint={-5}
        maxXPoint={5}
        xPointStep={0.1}
      />,
    );

    expect(baseScanSpy).toHaveBeenCalledTimes(0);
    expect(createViewportSpy).toHaveBeenCalledTimes(0);
  });
});

interface TrackedCanvasContext {
  totalCalls: number;
  clearRect: ReturnType<typeof vi.fn>;
  fillRect: ReturnType<typeof vi.fn>;
  strokeRect: ReturnType<typeof vi.fn>;
  fill: ReturnType<typeof vi.fn>;
  stroke: ReturnType<typeof vi.fn>;
  rect: ReturnType<typeof vi.fn>;
  moveTo: ReturnType<typeof vi.fn>;
  arc: ReturnType<typeof vi.fn>;
  clip: ReturnType<typeof vi.fn>;
  setTransform: ReturnType<typeof vi.fn>;
  resetCounts: () => void;
}

function createPerCanvasContextMock() {
  const contexts = new WeakMap<HTMLCanvasElement, TrackedCanvasContext>();
  const proxies = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

  const getSpyFor = (canvas: HTMLCanvasElement): TrackedCanvasContext => {
    const existing = contexts.get(canvas);
    if (existing) {
      return existing;
    }

    const tracked: TrackedCanvasContext = {
      totalCalls: 0,
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      rect: vi.fn(),
      moveTo: vi.fn(),
      arc: vi.fn(),
      clip: vi.fn(),
      setTransform: vi.fn(),
      resetCounts() {
        tracked.totalCalls = 0;
        tracked.clearRect.mockClear();
        tracked.fillRect.mockClear();
        tracked.strokeRect.mockClear();
        tracked.fill.mockClear();
        tracked.stroke.mockClear();
        tracked.rect.mockClear();
        tracked.moveTo.mockClear();
        tracked.arc.mockClear();
        tracked.clip.mockClear();
        tracked.setTransform.mockClear();
      },
    };
    contexts.set(canvas, tracked);

    const wrap = (fn: ReturnType<typeof vi.fn>) =>
      (...args: unknown[]) => {
        tracked.totalCalls += 1;
        return (fn as (...callArgs: unknown[]) => unknown)(...args);
      };

    const base: Record<string, unknown> = {
      clearRect: wrap(tracked.clearRect),
      fillRect: wrap(tracked.fillRect),
      strokeRect: wrap(tracked.strokeRect),
      fill: wrap(tracked.fill),
      stroke: wrap(tracked.stroke),
      rect: wrap(tracked.rect),
      moveTo: wrap(tracked.moveTo),
      arc: wrap(tracked.arc),
      clip: wrap(tracked.clip),
      setTransform: wrap(tracked.setTransform),
      measureText: wrap(vi.fn(() => ({ width: 48 }))),
      createLinearGradient: wrap(vi.fn(() => ({ addColorStop: vi.fn() }))),
    };

    const proxy = new Proxy(base, {
      get(target, prop: string) {
        if (!(prop in target)) {
          const spy = vi.fn();
          target[prop] = wrap(spy);
        }
        return target[prop];
      },
    }) as unknown as CanvasRenderingContext2D;

    proxies.set(canvas, proxy);
    return tracked;
  };

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    getSpyFor(this);
    return proxies.get(this) ?? null;
  });

  return { getSpyFor };
}

function installResizeObserverMock() {
  let callback: ResizeObserverCallback | null = null;
  class MockResizeObserver implements ResizeObserver {
    constructor(cb: ResizeObserverCallback) {
      callback = cb;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const original = window.ResizeObserver;
  window.ResizeObserver = MockResizeObserver;

  return {
    trigger(width: number, height: number) {
      if (!callback) return;
      act(() => {
        callback!(
          [
            {
              contentRect: { width, height } as DOMRectReadOnly,
            } as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        );
      });
    },
    restore() {
      window.ResizeObserver = original;
    },
  };
}

function updateTangentOnly(
  baseSim: CalculusSimulationResult,
  nextXPoint: number,
): CalculusSimulationResult {
  const nextParams = { ...baseSim.params, xPoint: nextXPoint };
  return {
    ...baseSim,
    params: nextParams,
    tangent: computeTangentLine(nextParams),
  };
}

describe('CalculusCanvas layered rendering', () => {
  it('renders two stacked canvases with aria-hidden static layer and interactive foreground layer', () => {
    const onChangeXPoint = vi.fn();
    const { container, rerender } = render(
      <CalculusCanvas
        simulation={makeSimulation({ xPoint: 1 })}
        theme="paper"
        onChangeXPoint={onChangeXPoint}
      />,
    );

    const canvases = Array.from(container.querySelectorAll('canvas'));
    expect(canvases).toHaveLength(2);

    const [staticCanvas, dynamicCanvas] = canvases;
    expect(staticCanvas).toHaveAttribute('aria-hidden', 'true');
    expect(staticCanvas).not.toHaveAttribute('role');
    expect(staticCanvas).toHaveClass('pointer-events-none', 'rounded-[15px]');

    expect(dynamicCanvas).toHaveClass('absolute', 'inset-0', 'rounded-[15px]');
    expect(
      screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' }),
    ).toBe(dynamicCanvas);

    rerender(<CalculusCanvas simulation={makeSimulation({ xPoint: 1 })} theme="chalkboard" />);
    expect(
      screen.getByRole('img', { name: /Grafico interattivo di f\(x\)/i }),
    ).toBe(dynamicCanvas);
    expect(staticCanvas).toHaveAttribute('aria-hidden', 'true');
  });

  it('performs 0 static canvas calls and <= 55 dynamic canvas calls on xPoint updates in default preset', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const initialSim = makeSimulation({
      riemannMethod: 'midpoint',
      riemannCount: 8,
      xPoint: 0.5,
    });

    const { container, rerender } = render(
      <CalculusCanvas
        simulation={initialSim}
        theme="paper"
        showRiemann
        showDerivative={false}
        showTangent
      />,
    );

    const [staticCanvas, dynamicCanvas] = Array.from(container.querySelectorAll('canvas'));
    const staticSpy = getSpyFor(staticCanvas);
    const dynamicSpy = getSpyFor(dynamicCanvas);

    expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(staticSpy.fillRect).toHaveBeenCalled();
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.fillRect).toHaveBeenCalledTimes(0);

    for (const nextX of [1.5, 2.0, 2.5, 3.0]) {
      staticSpy.resetCounts();
      dynamicSpy.resetCounts();

      rerender(
        <CalculusCanvas
          simulation={updateTangentOnly(initialSim, nextX)}
          theme="paper"
          showRiemann
          showDerivative={false}
          showTangent
        />,
      );

      expect(staticSpy.totalCalls).toBe(0);
      expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);
      expect(dynamicSpy.fillRect).toHaveBeenCalledTimes(0);
      expect(dynamicSpy.totalCalls).toBeGreaterThan(0);
      expect(dynamicSpy.totalCalls).toBeLessThanOrEqual(55);
    }
  });

  it('performs 0 static canvas calls (0 clip passes) and <= 55 dynamic calls in heavy trapezoid n=100 mode', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const heavySim = makeSimulation({
      riemannMethod: 'trapezoid',
      riemannCount: 100,
      xPoint: 0.5,
    });

    const { container, rerender } = render(
      <CalculusCanvas
        simulation={heavySim}
        theme="chalkboard"
        showRiemann
        showDerivative
        showTangent
      />,
    );

    const [staticCanvas, dynamicCanvas] = Array.from(container.querySelectorAll('canvas'));
    const staticSpy = getSpyFor(staticCanvas);
    const dynamicSpy = getSpyFor(dynamicCanvas);

    expect(staticSpy.totalCalls).toBeGreaterThan(0);
    expect(staticSpy.clip.mock.calls.length).toBeGreaterThan(0);
    expect(staticSpy.clip.mock.calls.length).toBeLessThanOrEqual(3);

    staticSpy.resetCounts();
    dynamicSpy.resetCounts();

    rerender(
      <CalculusCanvas
        simulation={updateTangentOnly(heavySim, 1.8)}
        theme="chalkboard"
        showRiemann
        showDerivative
        showTangent
      />,
    );

    expect(staticSpy.totalCalls).toBe(0);
    expect(staticSpy.clip).toHaveBeenCalledTimes(0);
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.totalCalls).toBeGreaterThan(0);
    expect(dynamicSpy.totalCalls).toBeLessThanOrEqual(55);
  });

  it('performs 0 static canvas calls on pointerdown and pointerup isDragging toggles', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const onChangeXPoint = vi.fn();
    const sim = makeSimulation({
      riemannMethod: 'trapezoid',
      riemannCount: 100,
      xPoint: 0,
    });

    const { container } = render(
      <CalculusCanvas
        simulation={sim}
        theme="paper"
        showRiemann
        showDerivative
        showTangent
        onChangeXPoint={onChangeXPoint}
      />,
    );

    const [staticCanvas, dynamicCanvas] = Array.from(container.querySelectorAll('canvas'));
    vi.spyOn(dynamicCanvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 720,
      height: 400,
      right: 720,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const staticSpy = getSpyFor(staticCanvas);
    const dynamicSpy = getSpyFor(dynamicCanvas);

    staticSpy.resetCounts();
    dynamicSpy.resetCounts();

    // Click at exact center x0=0 so xPoint stays unchanged while isDragging toggles true
    fireEvent.pointerDown(dynamicCanvas, { pointerId: 1, clientX: 372, clientY: 200 });
    expect(staticSpy.totalCalls).toBe(0);
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.totalCalls).toBeLessThanOrEqual(55);

    staticSpy.resetCounts();
    dynamicSpy.resetCounts();

    fireEvent.pointerUp(dynamicCanvas, { pointerId: 1, clientX: 372, clientY: 200 });
    expect(staticSpy.totalCalls).toBe(0);
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.totalCalls).toBeLessThanOrEqual(55);
  });

  it('repaints static canvas on theme, resize (with DPR sync), toggles, static data changes, and viewport expansion', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const resizeMock = installResizeObserverMock();
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      const sim = makeSimulation({ riemannMethod: 'midpoint', riemannCount: 8, xPoint: 0.5 });

      const { container, rerender } = render(
        <CalculusCanvas
          simulation={sim}
          theme="paper"
          showRiemann
          showDerivative={false}
          showTangent
        />,
      );

      const [staticCanvas, dynamicCanvas] = Array.from(container.querySelectorAll('canvas'));
      const staticSpy = getSpyFor(staticCanvas);
      const dynamicSpy = getSpyFor(dynamicCanvas);
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);
      expect(staticCanvas.width).toBe(dynamicCanvas.width);
      expect(staticCanvas.height).toBe(dynamicCanvas.height);

      // 1. Theme change
      rerender(
        <CalculusCanvas
          simulation={sim}
          theme="chalkboard"
          showRiemann
          showDerivative={false}
          showTangent
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(2);

      // 2. Toggle showRiemann
      rerender(
        <CalculusCanvas
          simulation={sim}
          theme="chalkboard"
          showRiemann={false}
          showDerivative={false}
          showTangent
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(3);

      // 3. Toggle showDerivative
      rerender(
        <CalculusCanvas
          simulation={sim}
          theme="chalkboard"
          showRiemann={false}
          showDerivative
          showTangent
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(4);

      // 4. Toggle showTangent (updates static legend and clears dynamic overlay)
      dynamicSpy.resetCounts();
      rerender(
        <CalculusCanvas
          simulation={sim}
          theme="chalkboard"
          showRiemann={false}
          showDerivative
          showTangent={false}
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(5);
      expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);

      // 5. Samples reference change
      rerender(
        <CalculusCanvas
          simulation={{ ...sim, samples: [...sim.samples] }}
          theme="chalkboard"
          showRiemann={false}
          showDerivative
          showTangent
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(6);

      // 6. Partitions reference change
      const withNewPartitions: CalculusSimulationResult = {
        ...sim,
        integral: { ...sim.integral, partitions: [...sim.integral.partitions] },
      };
      rerender(
        <CalculusCanvas
          simulation={withNewPartitions}
          theme="chalkboard"
          showRiemann
          showDerivative
          showTangent
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(7);

      // 7. Riemann method change
      const withTrapezoid: CalculusSimulationResult = {
        ...withNewPartitions,
        params: { ...withNewPartitions.params, riemannMethod: 'trapezoid' },
      };
      rerender(
        <CalculusCanvas
          simulation={withTrapezoid}
          theme="chalkboard"
          showRiemann
          showDerivative
          showTangent
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(8);

      // 8. Viewport expansion when tangent.y0 exceeds base vertical extrema
      dynamicSpy.resetCounts();
      const withExpandedViewport: CalculusSimulationResult = {
        ...withTrapezoid,
        tangent: { ...withTrapezoid.tangent, y0: 35 },
      };
      rerender(
        <CalculusCanvas
          simulation={withExpandedViewport}
          theme="chalkboard"
          showRiemann
          showDerivative
          showTangent
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(9);
      expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);

      // 9. Container resize syncs both canvases at DPR=2
      resizeMock.trigger(900, 500);
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(10);
      expect(staticCanvas.width).toBe(1800);
      expect(staticCanvas.height).toBe(1000);
      expect(dynamicCanvas.width).toBe(1800);
      expect(dynamicCanvas.height).toBe(1000);
    } finally {
      resizeMock.restore();
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });

  it('handles canvas.getContext("2d") throwing or returning null without crashing', () => {
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => {
        throw new Error('Canvas 2D not implemented');
      });

    expect(() =>
      render(<CalculusCanvas simulation={makeSimulation()} theme="paper" />),
    ).not.toThrow();

    cleanup();
    getContextSpy.mockReturnValue(null);

    expect(() =>
      render(<CalculusCanvas simulation={makeSimulation()} theme="chalkboard" />),
    ).not.toThrow();
  });
});

describe('CalculusCanvas trapezoid clip hoisting and path batching', () => {
  const cubicPresetParams = CALCULUS_PRESETS.find((p) => p.id === 'cubic-extrema')!.params;
  const rationalPresetParams = CALCULUS_PRESETS.find((p) => p.id === 'rational-arctan')!.params;

  it('uses at most 3 clips and keeps clip/fill/stroke counts identical between n=10 and n=100 for sign-crossing trapezoids', () => {
    const { getSpyFor } = createPerCanvasContextMock();

    const sim10 = simulateCalculus({
      ...cubicPresetParams,
      riemannMethod: 'trapezoid',
      riemannCount: 10,
    });
    const sim100 = simulateCalculus({
      ...cubicPresetParams,
      riemannMethod: 'trapezoid',
      riemannCount: 100,
    });

    const first = render(
      <CalculusCanvas simulation={sim10} theme="paper" showRiemann showDerivative={false} showTangent />,
    );
    const [staticCanvas10] = Array.from(first.container.querySelectorAll('canvas'));
    const spy10 = getSpyFor(staticCanvas10);
    const counts10 = {
      clip: spy10.clip.mock.calls.length,
      fill: spy10.fill.mock.calls.length,
      stroke: spy10.stroke.mock.calls.length,
    };
    first.unmount();

    const second = render(
      <CalculusCanvas simulation={sim100} theme="paper" showRiemann showDerivative={false} showTangent />,
    );
    const [staticCanvas100] = Array.from(second.container.querySelectorAll('canvas'));
    const spy100 = getSpyFor(staticCanvas100);
    const counts100 = {
      clip: spy100.clip.mock.calls.length,
      fill: spy100.fill.mock.calls.length,
      stroke: spy100.stroke.mock.calls.length,
    };

    // 1 plot clip + 2 half-plane clips (both positive and negative partitions present)
    expect(counts10.clip).toBeLessThanOrEqual(3);
    expect(counts10.clip).toBe(3);
    expect(counts100).toEqual(counts10);
  });

  it('uses at most 2 clips when all trapezoid partitions share one sign (positive or negative) and keeps draw counts constant from n=10 to n=100', () => {
    const { getSpyFor } = createPerCanvasContextMock();

    // All-positive preset: rational-arctan 2/(1+x^2) on [-1, 1]
    const pos10 = simulateCalculus({
      ...rationalPresetParams,
      riemannMethod: 'trapezoid',
      riemannCount: 10,
    });
    const pos100 = simulateCalculus({
      ...rationalPresetParams,
      riemannMethod: 'trapezoid',
      riemannCount: 100,
    });

    const firstPos = render(
      <CalculusCanvas simulation={pos10} theme="paper" showRiemann showDerivative={false} showTangent />,
    );
    const [posCanvas10] = Array.from(firstPos.container.querySelectorAll('canvas'));
    const posSpy10 = getSpyFor(posCanvas10);
    const posCounts10 = {
      clip: posSpy10.clip.mock.calls.length,
      fill: posSpy10.fill.mock.calls.length,
      stroke: posSpy10.stroke.mock.calls.length,
    };
    firstPos.unmount();

    const secondPos = render(
      <CalculusCanvas simulation={pos100} theme="paper" showRiemann showDerivative={false} showTangent />,
    );
    const [posCanvas100] = Array.from(secondPos.container.querySelectorAll('canvas'));
    const posSpy100 = getSpyFor(posCanvas100);
    const posCounts100 = {
      clip: posSpy100.clip.mock.calls.length,
      fill: posSpy100.fill.mock.calls.length,
      stroke: posSpy100.stroke.mock.calls.length,
    };
    secondPos.unmount();

    // 1 plot clip + 1 positive half-plane clip
    expect(posCounts10.clip).toBeLessThanOrEqual(2);
    expect(posCounts10.clip).toBe(2);
    expect(posCounts100).toEqual(posCounts10);

    // All-negative curve: -2/(1+x^2) on [-1, 1]
    const neg10 = simulateCalculus({
      ...rationalPresetParams,
      a: -2,
      riemannMethod: 'trapezoid',
      riemannCount: 10,
    });
    const neg100 = simulateCalculus({
      ...rationalPresetParams,
      a: -2,
      riemannMethod: 'trapezoid',
      riemannCount: 100,
    });

    const firstNeg = render(
      <CalculusCanvas simulation={neg10} theme="chalkboard" showRiemann showDerivative={false} showTangent />,
    );
    const [negCanvas10] = Array.from(firstNeg.container.querySelectorAll('canvas'));
    const negSpy10 = getSpyFor(negCanvas10);
    const negCounts10 = {
      clip: negSpy10.clip.mock.calls.length,
      fill: negSpy10.fill.mock.calls.length,
      stroke: negSpy10.stroke.mock.calls.length,
    };
    firstNeg.unmount();

    const secondNeg = render(
      <CalculusCanvas simulation={neg100} theme="chalkboard" showRiemann showDerivative={false} showTangent />,
    );
    const [negCanvas100] = Array.from(secondNeg.container.querySelectorAll('canvas'));
    const negSpy100 = getSpyFor(negCanvas100);
    const negCounts100 = {
      clip: negSpy100.clip.mock.calls.length,
      fill: negSpy100.fill.mock.calls.length,
      stroke: negSpy100.stroke.mock.calls.length,
    };

    expect(negCounts10.clip).toBeLessThanOrEqual(2);
    expect(negCounts10.clip).toBe(2);
    expect(negCounts100).toEqual(negCounts10);
  });

  it('skips half-plane clip passes when zeroY lies outside vertical plot bounds', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const finalizeSpy = vi.spyOn(calculusBounds, 'finalizeYBounds');

    const signCrossingSim = simulateCalculus({
      ...cubicPresetParams,
      riemannMethod: 'trapezoid',
      riemannCount: 10,
    });

    // Case 1: bounds strictly above 0 -> zeroY below plot bottom -> negativeClipHeight === 0
    finalizeSpy.mockReturnValue({ minY: 2, maxY: 12 });
    const aboveZero = render(
      <CalculusCanvas
        simulation={signCrossingSim}
        theme="paper"
        showRiemann
        showDerivative={false}
        showTangent
      />,
    );
    const [aboveCanvas] = Array.from(aboveZero.container.querySelectorAll('canvas'));
    const aboveSpy = getSpyFor(aboveCanvas);
    // 1 plot clip + 1 positive half-plane clip (negative half-plane skipped)
    expect(aboveSpy.clip.mock.calls.length).toBe(2);
    for (const callArgs of aboveSpy.rect.mock.calls) {
      expect(callArgs[3]).toBeGreaterThan(0);
    }
    aboveZero.unmount();

    // Case 2: bounds strictly below 0 -> zeroY above plot top -> positiveClipHeight === 0
    finalizeSpy.mockReturnValue({ minY: -12, maxY: -2 });
    const belowZero = render(
      <CalculusCanvas
        simulation={signCrossingSim}
        theme="chalkboard"
        showRiemann
        showDerivative={false}
        showTangent
      />,
    );
    const [belowCanvas] = Array.from(belowZero.container.querySelectorAll('canvas'));
    const belowSpy = getSpyFor(belowCanvas);
    // 1 plot clip + 1 negative half-plane clip (positive half-plane skipped)
    expect(belowSpy.clip.mock.calls.length).toBe(2);
    for (const callArgs of belowSpy.rect.mock.calls) {
      expect(callArgs[3]).toBeGreaterThan(0);
    }
  });
});

describe('CalculusCanvas rectangular Riemann path and sample-dot batching', () => {
  const cubicPresetParams = CALCULUS_PRESETS.find((p) => p.id === 'cubic-extrema')!.params;
  const rationalPresetParams = CALCULUS_PRESETS.find((p) => p.id === 'rational-arctan')!.params;
  const rectangularMethods = ['left', 'right', 'midpoint'] as const;

  const renderStaticCounts = (
    simulation: CalculusSimulationResult,
    theme: 'paper' | 'chalkboard' = 'paper',
    showRiemann = true,
  ) => {
    const { getSpyFor } = createPerCanvasContextMock();
    const view = render(
      <CalculusCanvas
        simulation={simulation}
        theme={theme}
        showRiemann={showRiemann}
        showDerivative={false}
        showTangent
      />,
    );
    const [staticCanvas] = Array.from(view.container.querySelectorAll('canvas'));
    const spy = getSpyFor(staticCanvas);
    const counts = {
      fillRect: spy.fillRect.mock.calls.length,
      strokeRect: spy.strokeRect.mock.calls.length,
      fill: spy.fill.mock.calls.length,
      stroke: spy.stroke.mock.calls.length,
      rect: spy.rect.mock.calls.length,
      arc: spy.arc.mock.calls.length,
      moveToCalls: spy.moveTo.mock.calls.slice(),
      arcCalls: spy.arc.mock.calls.slice(),
    };
    view.unmount();
    return counts;
  };

  it.each(rectangularMethods)(
    'batches mixed-sign rectangles and sample dots in %s mode with constant draw calls from n=10 to n=100',
    (method) => {
      const sim10 = simulateCalculus({
        ...cubicPresetParams,
        riemannMethod: method,
        riemannCount: 10,
      });
      const sim28 = simulateCalculus({
        ...cubicPresetParams,
        riemannMethod: method,
        riemannCount: 28,
      });
      const sim29 = simulateCalculus({
        ...cubicPresetParams,
        riemannMethod: method,
        riemannCount: 29,
      });
      const sim100 = simulateCalculus({
        ...cubicPresetParams,
        riemannMethod: method,
        riemannCount: 100,
      });

      const baseline = renderStaticCounts(sim100, 'paper', false);
      const counts10 = renderStaticCounts(sim10, 'paper', true);
      const counts28 = renderStaticCounts(sim28, 'paper', true);
      const counts29 = renderStaticCounts(sim29, 'paper', true);
      const counts100 = renderStaticCounts(sim100, 'paper', true);

      // Background fillRect (1) and plot frame strokeRect (1) only; 0 per-partition fillRect/strokeRect
      for (const counts of [counts10, counts28, counts29, counts100]) {
        expect(counts.fillRect).toBe(1);
        expect(counts.strokeRect).toBe(baseline.strokeRect);
        expect(counts.strokeRect).toBe(1);
      }

      // Stroke count is identical across n=10, 28, 29, 100 (2 rectangle strokes + 2 interval bound strokes)
      expect(counts10.stroke).toBe(counts100.stroke);
      expect(counts28.stroke).toBe(counts100.stroke);
      expect(counts29.stroke).toBe(counts100.stroke);
      expect(counts100.stroke - baseline.stroke).toBe(4);

      // At n > 28 (no sample dots): at most 2 fill + 2 stroke = 4 rectangle draw calls
      expect(counts100.fill - baseline.fill).toBe(2);
      expect(counts29.fill).toBe(counts100.fill);
      expect(counts100.arc).toBe(0);
      expect(counts29.arc).toBe(0);

      // At n <= 28 (batched sample dots): adds at most 2 dot fill calls (positive + negative)
      expect(counts10.fill - counts100.fill).toBe(2);
      expect(counts28.fill).toBe(counts10.fill);
      expect(counts10.arc).toBe(10);
      expect(counts28.arc).toBe(28);

      // Every batched dot arc is preceded by moveTo(samplePx + 2.2, heightPx) to prevent connecting lines
      for (const [samplePx, heightPx, radius] of counts10.arcCalls) {
        expect(radius).toBe(2.2);
        expect(counts10.moveToCalls).toContainEqual([
          (samplePx as number) + 2.2,
          heightPx as number,
        ]);
      }
    },
  );

  it.each(rectangularMethods)(
    'skips absent sign passes for all-positive and all-negative curves in %s mode from n=10 to n=100',
    (method) => {
      // All-positive curve: 2/(1+x^2) on [-1, 1]
      const pos10 = simulateCalculus({
        ...rationalPresetParams,
        riemannMethod: method,
        riemannCount: 10,
      });
      const pos100 = simulateCalculus({
        ...rationalPresetParams,
        riemannMethod: method,
        riemannCount: 100,
      });

      const posBaseline = renderStaticCounts(pos100, 'paper', false);
      const posCounts10 = renderStaticCounts(pos10, 'paper', true);
      const posCounts100 = renderStaticCounts(pos100, 'paper', true);

      expect(posCounts10.fillRect).toBe(1);
      expect(posCounts100.fillRect).toBe(1);
      expect(posCounts10.strokeRect).toBe(1);
      expect(posCounts100.strokeRect).toBe(1);
      // 1 rectangle stroke + 2 interval bound strokes
      expect(posCounts10.stroke).toBe(posCounts100.stroke);
      expect(posCounts100.stroke - posBaseline.stroke).toBe(3);
      // 1 rectangle fill at n=100 (2 rectangle draw calls total), +1 batched dot fill at n=10
      expect(posCounts100.fill - posBaseline.fill).toBe(1);
      expect(posCounts10.fill - posCounts100.fill).toBe(1);

      // All-negative curve: -2/(1+x^2) on [-1, 1]
      const neg10 = simulateCalculus({
        ...rationalPresetParams,
        a: -2,
        riemannMethod: method,
        riemannCount: 10,
      });
      const neg100 = simulateCalculus({
        ...rationalPresetParams,
        a: -2,
        riemannMethod: method,
        riemannCount: 100,
      });

      const negBaseline = renderStaticCounts(neg100, 'chalkboard', false);
      const negCounts10 = renderStaticCounts(neg10, 'chalkboard', true);
      const negCounts100 = renderStaticCounts(neg100, 'chalkboard', true);

      expect(negCounts10.fillRect).toBe(1);
      expect(negCounts100.fillRect).toBe(1);
      expect(negCounts10.strokeRect).toBe(1);
      expect(negCounts100.strokeRect).toBe(1);
      // 1 rectangle stroke + 2 interval bound strokes
      expect(negCounts10.stroke).toBe(negCounts100.stroke);
      expect(negCounts100.stroke - negBaseline.stroke).toBe(3);
      // 1 rectangle fill at n=100 (2 rectangle draw calls total), +1 batched dot fill at n=10
      expect(negCounts100.fill - negBaseline.fill).toBe(1);
      expect(negCounts10.fill - negCounts100.fill).toBe(1);
    },
  );

  it('classifies zero-height partitions in the positive group without issuing a negative pass', () => {
    const baseSim = simulateCalculus({
      ...rationalPresetParams,
      riemannMethod: 'midpoint',
      riemannCount: 6,
    });
    const zeroHeightSim: CalculusSimulationResult = {
      ...baseSim,
      integral: {
        ...baseSim.integral,
        partitions: baseSim.integral.partitions.map((part, index) =>
          index === 0 ? { ...part, height: 0 } : part,
        ),
      },
    };

    const baseline = renderStaticCounts(zeroHeightSim, 'paper', false);
    const counts = renderStaticCounts(zeroHeightSim, 'paper', true);

    // Only positive pass runs: 1 rect fill + 1 batched dot fill, 1 rect stroke + 2 interval strokes
    expect(counts.fill - baseline.fill).toBe(2);
    expect(counts.stroke - baseline.stroke).toBe(3);
    expect(counts.arc).toBe(6);
  });
});
