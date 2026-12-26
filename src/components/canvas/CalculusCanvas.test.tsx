import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CALCULUS_PRESETS, simulateCalculus, type CalculusParams } from '../../engine/calculus';
import { CalculusCanvas } from './CalculusCanvas';

afterEach(cleanup);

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
