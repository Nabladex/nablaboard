import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParameterDefinition } from '../../engine/types';
import { MemoizedParameterSlider, ParameterSlider } from './ParameterSlider';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const VELOCITY_DEF: ParameterDefinition = {
  id: 'v0',
  label: 'Velocità iniziale',
  symbolLatex: 'v_0',
  unit: 'm/s',
  min: 0,
  max: 100,
  step: 1,
  defaultValue: 25,
};

describe('ParameterSlider', () => {
  it('renders label, unit, KaTeX symbol, and current numeric value', () => {
    render(<ParameterSlider definition={VELOCITY_DEF} value={25} onChange={vi.fn()} />);

    expect(screen.getByText('Velocità iniziale')).toBeInTheDocument();
    expect(screen.getByText('m/s')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Velocità iniziale' })).toHaveValue('25');
    expect(screen.getByRole('spinbutton', { name: 'Velocità iniziale (valore numerico)' })).toHaveValue(25);
  });

  it('calls onChange when moving the range slider', () => {
    const onChange = vi.fn();
    render(<ParameterSlider definition={VELOCITY_DEF} value={25} onChange={onChange} />);

    const slider = screen.getByRole('slider', { name: 'Velocità iniziale' });
    fireEvent.change(slider, { target: { value: '42' } });

    expect(onChange).toHaveBeenCalledWith(42);
  });

  it('clamps numeric input to min/max bounds and updates controlled state', () => {
    function ControlledSlider() {
      const [val, setVal] = useState(25);
      return <ParameterSlider definition={VELOCITY_DEF} value={val} onChange={setVal} />;
    }

    render(<ControlledSlider />);
    const numberInput = screen.getByRole('spinbutton', {
      name: 'Velocità iniziale (valore numerico)',
    });

    fireEvent.focus(numberInput);
    fireEvent.change(numberInput, { target: { value: '250' } });
    fireEvent.blur(numberInput);
    expect(numberInput).toHaveValue(100);

    fireEvent.focus(numberInput);
    fireEvent.change(numberInput, { target: { value: '-10' } });
    fireEvent.blur(numberInput);
    expect(numberInput).toHaveValue(0);
  });

  it('does not suppress the keyboard focus outline on the numeric input', () => {
    render(<ParameterSlider definition={VELOCITY_DEF} value={25} onChange={vi.fn()} />);

    const numberInput = screen.getByRole('spinbutton', {
      name: 'Velocità iniziale (valore numerico)',
    });

    expect(numberInput.className).not.toMatch(/\b(focus:)?outline-none\b/);
  });

  it('derives displayed numeric text in a single React commit on external value updates without post-commit useEffect', () => {
    const decimalDef: ParameterDefinition = {
      id: 'x0',
      label: 'Punto di tangenza',
      symbolLatex: 'x_0',
      unit: '',
      min: -5,
      max: 5,
      step: 0.1,
      defaultValue: 0,
    };
    const onChange = vi.fn();
    let commits = 0;

    const { rerender } = render(
      <Profiler
        id="slider"
        onRender={() => {
          commits += 1;
        }}
      >
        <ParameterSlider definition={decimalDef} value={0} onChange={onChange} />
      </Profiler>,
    );

    commits = 0;
    for (let i = 1; i <= 10; i += 1) {
      const next = Number((i * 0.1).toFixed(1));
      rerender(
        <Profiler
          id="slider"
          onRender={() => {
            commits += 1;
          }}
        >
          <ParameterSlider definition={decimalDef} value={next} onChange={onChange} />
        </Profiler>,
      );
    }

    // Exactly 1 commit per external value update (no post-commit useEffect double commit)
    expect(commits).toBe(10);
    expect(
      screen.getByRole('spinbutton', { name: 'Punto di tangenza (valore numerico)' }),
    ).toHaveValue(1);
  });

  it('skips re-render via React.memo when props are unchanged', () => {
    const onChange = vi.fn();
    const innerSpy = vi.spyOn(
      MemoizedParameterSlider as unknown as { type: (...args: unknown[]) => unknown },
      'type',
    );

    const { rerender } = render(
      <ParameterSlider definition={VELOCITY_DEF} value={25} onChange={onChange} />,
    );
    expect(innerSpy).toHaveBeenCalledTimes(1);

    rerender(<ParameterSlider definition={VELOCITY_DEF} value={25} onChange={onChange} />);
    expect(innerSpy).toHaveBeenCalledTimes(1);

    rerender(<ParameterSlider definition={VELOCITY_DEF} value={30} onChange={onChange} />);
    expect(innerSpy).toHaveBeenCalledTimes(2);
  });

  it('supports Enter commit and Escape revert on the numeric input', () => {
    function ControlledSlider() {
      const [val, setVal] = useState(25);
      return <ParameterSlider definition={VELOCITY_DEF} value={val} onChange={setVal} />;
    }

    render(<ControlledSlider />);
    const numberInput = screen.getByRole('spinbutton', {
      name: 'Velocità iniziale (valore numerico)',
    }) as HTMLInputElement;

    // Enter commits and blurs
    fireEvent.focus(numberInput);
    fireEvent.change(numberInput, { target: { value: '60' } });
    fireEvent.keyDown(numberInput, { key: 'Enter' });
    expect(numberInput).toHaveValue(60);

    // Escape reverts invalid/cleared draft text back to formatted value
    fireEvent.focus(numberInput);
    fireEvent.change(numberInput, { target: { value: '' } });
    expect(numberInput.value).toBe('');
    fireEvent.keyDown(numberInput, { key: 'Escape' });
    expect(numberInput).toHaveValue(60);
  });
});
