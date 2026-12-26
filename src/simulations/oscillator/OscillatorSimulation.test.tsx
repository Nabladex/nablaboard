import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OscillatorSimulation } from './OscillatorSimulation';

afterEach(cleanup);

function parseNumber(text: string | null | undefined): number {
  if (!text) {
    return Number.NaN;
  }
  const match = text.match(/([\d.]+)/);
  return match ? Number(match[1]) : Number.NaN;
}

describe('OscillatorSimulation', () => {
  it('mounts cleanly with canvas, presets, energy panel, playback bar, and live metrics', () => {
    render(<OscillatorSimulation />);

    expect(screen.getByRole('heading', { name: 'Oscillatore Armonico' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: /Animazione massa-molla e grafico dello spostamento x\(t\)/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Preset rapidi oscillatore' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Controlli di riproduzione' })).toBeInTheDocument();
    expect(screen.getByTestId('energy-kinetic')).toBeInTheDocument();
    expect(screen.getByTestId('energy-potential')).toBeInTheDocument();
    expect(screen.getByTestId('energy-dissipated')).toBeInTheDocument();
    expect(screen.getByTestId('damping-regime-badge')).toHaveTextContent('Sottocritico');
    expect(screen.getByTestId('metric-omega0')).toBeInTheDocument();
    expect(screen.getByTestId('metric-t0')).toBeInTheDocument();
    expect(screen.getByTestId('metric-zeta')).toBeInTheDocument();
    expect(screen.getByTestId('metric-td')).toBeInTheDocument();
    expect(screen.getByTestId('metric-e0')).toBeInTheDocument();
    expect(screen.getByTestId('metric-xmax')).toBeInTheDocument();
  });

  it('updates damping regime badge and metrics when switching presets', () => {
    render(<OscillatorSimulation />);

    const initialZeta = parseNumber(screen.getByTestId('metric-zeta').textContent);
    expect(initialZeta).toBeGreaterThan(0);
    expect(initialZeta).toBeLessThan(1);

    fireEvent.click(screen.getByRole('button', { name: /Smorzamento critico/i }));
    expect(screen.getByTestId('damping-regime-badge')).toHaveTextContent('Critico');
    expect(parseNumber(screen.getByTestId('metric-zeta').textContent)).toBeCloseTo(1, 2);
    expect(screen.getByTestId('metric-td')).toHaveTextContent('—');

    fireEvent.click(screen.getByRole('button', { name: /Smorzamento sovracritico/i }));
    expect(screen.getByTestId('damping-regime-badge')).toHaveTextContent('Sovracritico');
    expect(parseNumber(screen.getByTestId('metric-zeta').textContent)).toBeGreaterThan(1);
    expect(screen.getByTestId('metric-td')).toHaveTextContent('—');

    fireEvent.click(screen.getByRole('button', { name: /Moto armonico semplice/i }));
    expect(screen.getByTestId('damping-regime-badge')).toHaveTextContent('Non smorzato');
    expect(parseNumber(screen.getByTestId('metric-zeta').textContent)).toBeCloseTo(0, 3);
    expect(parseNumber(screen.getByTestId('metric-td').textContent)).toBeGreaterThan(0);
  });

  it('switches between Grafico x(t) and Ritratto di fase views', () => {
    render(<OscillatorSimulation />);

    const timeTab = screen.getByRole('tab', { name: /Grafico x\(t\)/i });
    const phaseTab = screen.getByRole('tab', { name: /Ritratto di fase/i });

    expect(timeTab).toHaveAttribute('aria-selected', 'true');
    expect(phaseTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(phaseTab);
    expect(timeTab).toHaveAttribute('aria-selected', 'false');
    expect(phaseTab).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('img', {
        name: /Animazione massa-molla e ritratto di fase v vs x/i,
      }),
    ).toBeInTheDocument();

    fireEvent.click(timeTab);
    expect(timeTab).toHaveAttribute('aria-selected', 'true');
    expect(phaseTab).toHaveAttribute('aria-selected', 'false');
  });
});
