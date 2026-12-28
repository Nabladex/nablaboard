import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { OscillatorSample } from '../../engine/oscillator';
import { EnergyBarPanel } from './EnergyBarPanel';

afterEach(() => {
  cleanup();
});

function createSample(overrides: Partial<OscillatorSample> = {}): OscillatorSample {
  return {
    t: 1.25,
    x: 0.5,
    v: 1.0,
    a: -4.0,
    kineticEnergy: 3,
    potentialEnergy: 5,
    totalEnergy: 8,
    dissipatedEnergy: 2,
    ...overrides,
  };
}

function getBarFill(label: 'Cinetica' | 'Potenziale' | 'Dissipata'): HTMLElement {
  const track = screen.getByRole('progressbar', { name: `Energia ${label}` });
  const fill = track.firstElementChild;
  if (!(fill instanceof HTMLElement)) {
    throw new Error(`Expected inner fill element for Energia ${label}`);
  }
  return fill;
}

describe('EnergyBarPanel', () => {
  it('renders GPU-composited scaleX transforms without width transitions for all three bars', () => {
    const sample = createSample({
      kineticEnergy: 3,
      potentialEnergy: 5,
      dissipatedEnergy: 2,
    });

    render(<EnergyBarPanel currentSample={sample} initialEnergy={10} />);

    const bars: Array<{
      label: 'Cinetica' | 'Potenziale' | 'Dissipata';
      expectedRatio: number;
      expectedValueNow: string;
      expectedColor: string;
      testId: string;
      expectedText: string;
    }> = [
      {
        label: 'Cinetica',
        expectedRatio: 0.3,
        expectedValueNow: '30',
        expectedColor: 'var(--nb-accent-secondary)',
        testId: 'energy-kinetic',
        expectedText: '3.00 J (30%)',
      },
      {
        label: 'Potenziale',
        expectedRatio: 0.5,
        expectedValueNow: '50',
        expectedColor: 'var(--nb-accent)',
        testId: 'energy-potential',
        expectedText: '5.00 J (50%)',
      },
      {
        label: 'Dissipata',
        expectedRatio: 0.2,
        expectedValueNow: '20',
        expectedColor: 'var(--nb-text-muted)',
        testId: 'energy-dissipated',
        expectedText: '2.00 J (20%)',
      },
    ];

    expect(screen.getByTestId('energy-initial')).toHaveTextContent('E₀ = 10.00 J');

    for (const bar of bars) {
      const track = screen.getByRole('progressbar', { name: `Energia ${bar.label}` });
      expect(track).toHaveClass('h-2.5', 'w-full', 'overflow-hidden', 'rounded-full', 'border');
      expect(track.style.borderColor).toBe('var(--nb-control-border)');
      expect(track).toHaveAttribute('aria-valuemin', '0');
      expect(track).toHaveAttribute('aria-valuemax', '100');
      expect(track).toHaveAttribute('aria-valuenow', bar.expectedValueNow);

      const fill = getBarFill(bar.label);
      expect(fill).toHaveClass('h-full', 'w-full', 'origin-left', 'will-change-transform');
      expect(fill).not.toHaveClass('transition-[width]');
      expect(fill).not.toHaveClass('duration-75');
      expect(fill).not.toHaveClass('rounded-full');
      expect(fill.style.width).toBe('');
      expect(fill.style.transform).toBe(`scaleX(${bar.expectedRatio})`);
      expect(fill.style.backgroundColor).toBe(bar.expectedColor);

      expect(screen.getByTestId(bar.testId)).toHaveTextContent(bar.expectedText);
    }
  });

  it('supports direct numeric props without currentSample and defaults missing values to zero', () => {
    render(
      <EnergyBarPanel
        kineticEnergy={2.5}
        potentialEnergy={7.5}
        initialEnergy={10}
      />,
    );

    expect(getBarFill('Cinetica').style.transform).toBe('scaleX(0.25)');
    expect(getBarFill('Potenziale').style.transform).toBe('scaleX(0.75)');
    expect(getBarFill('Dissipata').style.transform).toBe('scaleX(0)');

    expect(screen.getByTestId('energy-kinetic')).toHaveTextContent('2.50 J (25%)');
    expect(screen.getByTestId('energy-potential')).toHaveTextContent('7.50 J (75%)');
    expect(screen.getByTestId('energy-dissipated')).toHaveTextContent('0.00 J (0%)');
  });

  it('clamps negative ratios to 0 and ratios above 1 to 1', () => {
    render(
      <EnergyBarPanel
        kineticEnergy={-4}
        potentialEnergy={15}
        dissipatedEnergy={5}
        initialEnergy={10}
      />,
    );

    const kineticTrack = screen.getByRole('progressbar', { name: 'Energia Cinetica' });
    const potentialTrack = screen.getByRole('progressbar', { name: 'Energia Potenziale' });
    const dissipatedTrack = screen.getByRole('progressbar', { name: 'Energia Dissipata' });

    expect(getBarFill('Cinetica').style.transform).toBe('scaleX(0)');
    expect(kineticTrack).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByTestId('energy-kinetic')).toHaveTextContent('-4.00 J (0%)');

    expect(getBarFill('Potenziale').style.transform).toBe('scaleX(1)');
    expect(potentialTrack).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByTestId('energy-potential')).toHaveTextContent('15.00 J (100%)');

    expect(getBarFill('Dissipata').style.transform).toBe('scaleX(0.5)');
    expect(dissipatedTrack).toHaveAttribute('aria-valuenow', '50');
  });

  it('outputs scaleX(0) for all bars when initialEnergy <= 1e-9', () => {
    const { rerender } = render(
      <EnergyBarPanel
        kineticEnergy={5}
        potentialEnergy={5}
        dissipatedEnergy={5}
        initialEnergy={0}
      />,
    );

    for (const label of ['Cinetica', 'Potenziale', 'Dissipata'] as const) {
      expect(getBarFill(label).style.transform).toBe('scaleX(0)');
      expect(screen.getByRole('progressbar', { name: `Energia ${label}` })).toHaveAttribute(
        'aria-valuenow',
        '0',
      );
    }

    rerender(
      <EnergyBarPanel
        kineticEnergy={5}
        potentialEnergy={5}
        dissipatedEnergy={5}
        initialEnergy={1e-9}
      />,
    );

    for (const label of ['Cinetica', 'Potenziale', 'Dissipata'] as const) {
      expect(getBarFill(label).style.transform).toBe('scaleX(0)');
    }
  });

  it('guards non-finite ratios (NaN, Infinity, -Infinity) to scaleX(0)', () => {
    render(
      <EnergyBarPanel
        kineticEnergy={Number.NaN}
        potentialEnergy={Number.POSITIVE_INFINITY}
        dissipatedEnergy={Number.NEGATIVE_INFINITY}
        initialEnergy={10}
      />,
    );

    for (const label of ['Cinetica', 'Potenziale', 'Dissipata'] as const) {
      const fill = getBarFill(label);
      expect(fill.style.transform).toBe('scaleX(0)');
      expect(fill.style.width).toBe('');
      expect(screen.getByRole('progressbar', { name: `Energia ${label}` })).toHaveAttribute(
        'aria-valuenow',
        '0',
      );
    }
  });
});
