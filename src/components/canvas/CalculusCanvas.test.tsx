import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
