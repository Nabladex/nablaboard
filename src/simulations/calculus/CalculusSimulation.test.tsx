import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CalculusCanvas } from '../../components/canvas';
import { CALCULUS_PRESETS, simulateCalculus } from '../../engine/calculus';
import { useAppStore } from '../../store/useAppStore';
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

  it("toggles derivative curve f'(x) without errors", () => {
    render(<CalculusSimulation />);

    const derivativeToggle = screen.getByRole('switch', { name: /Mostra curva f'\(x\)/i });
    expect(derivativeToggle).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(derivativeToggle);
    expect(derivativeToggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(derivativeToggle);
    expect(derivativeToggle).toHaveAttribute('aria-checked', 'false');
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
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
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
});
