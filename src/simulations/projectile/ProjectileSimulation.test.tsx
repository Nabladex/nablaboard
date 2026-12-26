import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const renderCounts = {
  parameterSlider: 0,
  mathFormula: 0,
  worksheetExportModal: 0,
};

vi.mock('../../components/controls/ParameterSlider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../components/controls/ParameterSlider')>();
  return {
    ...actual,
    ParameterSlider: (props: Parameters<typeof actual.ParameterSlider>[0]) => {
      renderCounts.parameterSlider += 1;
      return actual.ParameterSlider(props);
    },
  };
});

vi.mock('../../components/common/MathFormula', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../components/common/MathFormula')>();
  return {
    ...actual,
    MathFormula: (props: Parameters<typeof actual.MathFormula>[0]) => {
      renderCounts.mathFormula += 1;
      return actual.MathFormula(props);
    },
  };
});

vi.mock('../../components/common/WorksheetExportModal', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../components/common/WorksheetExportModal')>();
  return {
    ...actual,
    WorksheetExportModal: (props: Parameters<typeof actual.WorksheetExportModal>[0]) => {
      renderCounts.worksheetExportModal += 1;
      return actual.WorksheetExportModal(props);
    },
  };
});

import { ProjectileSimulation } from './ProjectileSimulation';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createRafHarness() {
  let nextId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();
  let now = 0;

  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
    const id = nextId++;
    callbacks.set(id, cb);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id: number) => {
    callbacks.delete(id);
  });

  return {
    step(dtMs = 16) {
      now += dtMs;
      const pending = Array.from(callbacks.entries());
      callbacks.clear();
      act(() => {
        for (const [, cb] of pending) {
          cb(now);
        }
      });
    },
  };
}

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

  it('does not re-render static controls across 60 playback frames', () => {
    const raf = createRafHarness();
    render(<ProjectileSimulation />);

    fireEvent.click(screen.getByRole('button', { name: 'Play, avvia simulazione' }));
    // First tick initializes the frame timestamp anchor
    raf.step(16);

    const sliderBefore = renderCounts.parameterSlider;
    const formulaBefore = renderCounts.mathFormula;
    const modalBefore = renderCounts.worksheetExportModal;

    for (let i = 0; i < 60; i++) {
      raf.step(16);
    }

    expect(screen.getByTestId('playback-time').textContent).not.toContain('0.00s /');
    expect(renderCounts.parameterSlider - sliderBefore).toBe(0);
    expect(renderCounts.mathFormula - formulaBefore).toBe(0);
    expect(renderCounts.worksheetExportModal - modalBefore).toBe(0);
  });

  it('pauses and resets playback time to zero when parameters or presets change', () => {
    const raf = createRafHarness();
    render(<ProjectileSimulation />);

    fireEvent.click(screen.getByRole('button', { name: 'Play, avvia simulazione' }));
    raf.step(16);
    raf.step(200);
    expect(screen.getByTestId('playback-time').textContent).toContain('0.20s');
    expect(screen.getByRole('button', { name: 'Pausa, metti in pausa' })).toBeInTheDocument();

    // Changing a preset pauses and resets to 0.00s
    fireEvent.click(screen.getByRole('button', { name: /Sulla Luna/i }));
    expect(screen.getByTestId('playback-time').textContent).toContain('0.00s');
    expect(screen.getByRole('button', { name: 'Play, avvia simulazione' })).toBeInTheDocument();

    // Seek forward, then change a slider -> resets to 0.00s
    const scrubber = screen.getByRole('slider', { name: 'Tempo simulazione' });
    fireEvent.change(scrubber, { target: { value: '1.5' } });
    expect(screen.getByTestId('playback-time').textContent).toContain('1.50s');

    const v0Slider = screen.getByRole('slider', { name: /Velocità iniziale/i });
    fireEvent.change(v0Slider, { target: { value: '30' } });
    expect(screen.getByTestId('playback-time').textContent).toContain('0.00s');
  });
});
