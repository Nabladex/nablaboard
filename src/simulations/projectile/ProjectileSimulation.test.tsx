import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProjectileSimulation } from './ProjectileSimulation';

afterEach(cleanup);

function parseMeters(text: string | null | undefined): number {
  if (!text) {
    return Number.NaN;
  }
  const match = text.match(/([\d.]+)/);
  return match ? Number(match[1]) : Number.NaN;
}

describe('ProjectileSimulation', () => {
  it('mounts cleanly with canvas, presets, playback bar, parameter sliders, and live metrics', () => {
    render(<ProjectileSimulation />);

    expect(screen.getByRole('heading', { name: 'Moto Parabolico' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Grafico interattivo della traiettoria del moto parabolico',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Controlli di riproduzione' })).toBeInTheDocument();
    expect(screen.getByTestId('metric-range')).toBeInTheDocument();
    expect(screen.getByTestId('metric-max-height')).toBeInTheDocument();
    expect(screen.getByTestId('metric-flight-time')).toBeInTheDocument();
    expect(screen.getByTestId('metric-impact-speed')).toBeInTheDocument();
  });

  it('updates metrics when switching presets (e.g., Sulla Luna increases range)', () => {
    render(<ProjectileSimulation />);

    const initialRange = parseMeters(screen.getByTestId('metric-range').textContent);
    expect(initialRange).toBeGreaterThan(0);

    const moonPresetBtn = screen.getByRole('button', { name: /Sulla Luna/i });
    fireEvent.click(moonPresetBtn);

    const moonRange = parseMeters(screen.getByTestId('metric-range').textContent);
    expect(moonRange).toBeGreaterThan(initialRange);
  });

  it('shows ideal comparison metrics when selecting the air drag preset', () => {
    render(<ProjectileSimulation />);

    const dragPresetBtn = screen.getByRole('button', { name: /attrito dell'aria/i });
    fireEvent.click(dragPresetBtn);

    expect(screen.getByText('Attrito quadratico attivo')).toBeInTheDocument();
    expect(screen.getAllByText(/ideale:/i).length).toBe(4);
  });
});
