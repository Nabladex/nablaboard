import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalculusSimulation } from './CalculusSimulation';

afterEach(cleanup);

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
    expect(
      screen.getByRole('img', { name: /Grafico interattivo di f\(x\)/i }),
    ).toBeInTheDocument();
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
      screen.getByRole('img', { name: /partizioni di Riemann \(trapezi\)/i }),
    ).toBeInTheDocument();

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
});
