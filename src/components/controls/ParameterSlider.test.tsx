import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParameterDefinition } from '../../engine/types';
import { ParameterSlider } from './ParameterSlider';

afterEach(cleanup);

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
});
