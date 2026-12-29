import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const renderCounts = {
  parameterSlider: 0,
  worksheetExportModal: 0,
  interpolateCalls: 0,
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

vi.mock('../../components/canvas/interpolateOscillatorSample', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../components/canvas/interpolateOscillatorSample')>();
  return {
    ...actual,
    interpolateOscillatorSample: (
      ...args: Parameters<typeof actual.interpolateOscillatorSample>
    ) => {
      renderCounts.interpolateCalls += 1;
      return actual.interpolateOscillatorSample(...args);
    },
  };
});

import { OscillatorCanvas } from '../../components/canvas';
import {
  MemoizedParameterSlider,
  type ParameterSliderProps,
} from '../../components/controls/ParameterSlider';
import { OSCILLATOR_PRESETS, simulateOscillator } from '../../engine/oscillator';
import { OscillatorSimulation } from './OscillatorSimulation';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createRafHarness() {
  let nextId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();
  let now = 0;

  const rafSpy = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((cb: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    });
  const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id: number) => {
    callbacks.delete(id);
  });

  return {
    rafSpy,
    cancelSpy,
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

function mockCanvasContext2D() {
  const clearRect = vi.fn();
  const base: Record<string, unknown> = {
    clearRect,
    setTransform: vi.fn(),
    measureText: vi.fn(() => ({ width: 24 })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };
  const ctx = new Proxy(base, {
    get(target, prop: string) {
      if (!(prop in target)) {
        target[prop] = vi.fn();
      }
      return target[prop];
    },
  }) as unknown as CanvasRenderingContext2D;

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
  return { clearRect };
}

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

  it('supports roving tabindex, arrow/Home/End keys, and tabpanel ARIA linkage on the chart tablist', () => {
    render(<OscillatorSimulation />);

    const timeTab = screen.getByRole('tab', { name: /Grafico x\(t\)/i });
    const phaseTab = screen.getByRole('tab', { name: /Ritratto di fase/i });
    const tabpanel = screen.getByRole('tabpanel');

    // Roving tabIndex starts with [0, -1]
    expect(timeTab.tabIndex).toBe(0);
    expect(phaseTab.tabIndex).toBe(-1);

    // Stable IDs, aria-controls, and aria-labelledby linkage
    expect(timeTab.id).toBeTruthy();
    expect(phaseTab.id).toBeTruthy();
    expect(tabpanel.id).toBeTruthy();
    expect(timeTab).toHaveAttribute('aria-controls', tabpanel.id);
    expect(phaseTab).toHaveAttribute('aria-controls', tabpanel.id);
    expect(tabpanel).toHaveAttribute('aria-labelledby', timeTab.id);

    // ArrowRight moves focus and selection to Ritratto di fase
    timeTab.focus();
    fireEvent.keyDown(timeTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(phaseTab);
    expect(phaseTab).toHaveAttribute('aria-selected', 'true');
    expect(timeTab).toHaveAttribute('aria-selected', 'false');
    expect(timeTab.tabIndex).toBe(-1);
    expect(phaseTab.tabIndex).toBe(0);
    expect(tabpanel).toHaveAttribute('aria-labelledby', phaseTab.id);

    // ArrowRight wraps back to Grafico x(t)
    fireEvent.keyDown(phaseTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(timeTab);
    expect(timeTab).toHaveAttribute('aria-selected', 'true');
    expect(tabpanel).toHaveAttribute('aria-labelledby', timeTab.id);

    // ArrowLeft wraps to Ritratto di fase
    fireEvent.keyDown(timeTab, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(phaseTab);
    expect(phaseTab).toHaveAttribute('aria-selected', 'true');

    // Home selects first tab; End selects last tab
    fireEvent.keyDown(phaseTab, { key: 'Home' });
    expect(document.activeElement).toBe(timeTab);
    expect(timeTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(timeTab, { key: 'End' });
    expect(document.activeElement).toBe(phaseTab);
    expect(phaseTab).toHaveAttribute('aria-selected', 'true');
  });

  it('does not re-render static controls and calls interpolateOscillatorSample once per frame across 60 playback frames', () => {
    const raf = createRafHarness();
    render(<OscillatorSimulation />);

    fireEvent.click(screen.getByRole('button', { name: 'Play simulazione' }));
    // First tick initializes the frame timestamp anchor
    raf.step(16);

    const sliderBefore = renderCounts.parameterSlider;
    const modalBefore = renderCounts.worksheetExportModal;
    const interpolateBefore = renderCounts.interpolateCalls;

    for (let i = 0; i < 60; i++) {
      raf.step(16);
    }

    expect(screen.getByTestId('playback-time').textContent).not.toContain('0.00s /');
    expect(renderCounts.parameterSlider - sliderBefore).toBe(0);
    expect(renderCounts.worksheetExportModal - modalBefore).toBe(0);
    expect(renderCounts.interpolateCalls - interpolateBefore).toBe(60);
  });

  it('pauses and resets playback time to zero when parameters or presets change', () => {
    const raf = createRafHarness();
    render(<OscillatorSimulation />);

    fireEvent.click(screen.getByRole('button', { name: 'Play simulazione' }));
    raf.step(16);
    raf.step(200);
    expect(screen.getByTestId('playback-time').textContent).toContain('0.20s');
    expect(screen.getByRole('button', { name: 'Pausa simulazione' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Smorzamento critico/i }));
    expect(screen.getByTestId('playback-time').textContent).toContain('0.00s');
    expect(screen.getByRole('button', { name: 'Play simulazione' })).toBeInTheDocument();

    const scrubber = screen.getByRole('slider', { name: 'Tempo simulazione' });
    fireEvent.change(scrubber, { target: { value: '2.0' } });
    expect(screen.getByTestId('playback-time').textContent).toContain('2.00s');

    const massSlider = screen.getByRole('slider', { name: /Massa/i });
    fireEvent.change(massSlider, { target: { value: '2' } });
    expect(screen.getByTestId('playback-time').textContent).toContain('0.00s');
  });

  it('falls back to interpolateOscillatorSample when OscillatorCanvas is rendered standalone without currentSample', () => {
    const preset = OSCILLATOR_PRESETS[0];
    const sim = simulateOscillator(preset.params);
    const interpolateBefore = renderCounts.interpolateCalls;

    render(
      <OscillatorCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={0.5}
        duration={preset.params.duration}
        mass={preset.params.mass}
        stiffness={preset.params.stiffness}
        damping={preset.params.damping}
        x0={preset.params.x0}
        v0={preset.params.v0}
        viewMode="time"
        theme="paper"
      />,
    );

    expect(renderCounts.interpolateCalls - interpolateBefore).toBe(1);
  });

  it('paints OscillatorCanvas synchronously without nested requestAnimationFrame calls during scrubbing and playback', () => {
    const raf = createRafHarness();
    const { clearRect } = mockCanvasContext2D();

    render(<OscillatorSimulation />);

    // Initial mount paints synchronously without queuing a canvas rAF
    expect(clearRect.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(raf.rafSpy).toHaveBeenCalledTimes(0);

    // Manual timeline scrubbing paints synchronously alongside PlaybackBar and telemetry overlay
    const drawsBeforeScrub = clearRect.mock.calls.length;
    const scrubber = screen.getByRole('slider', { name: 'Tempo simulazione' });
    fireEvent.change(scrubber, { target: { value: '1.5' } });
    expect(screen.getByTestId('playback-time').textContent).toContain('1.50s');
    expect(screen.getByText('1.50 s')).toBeInTheDocument();
    expect(clearRect.mock.calls.length).toBe(drawsBeforeScrub + 1);
    expect(raf.rafSpy).toHaveBeenCalledTimes(0);

    // Reset to start and run N playback frames: exactly N rAF callbacks, 0 canvas cancels, N synchronous draws
    fireEvent.change(scrubber, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Play simulazione' }));
    // First tick initializes the frame timestamp anchor
    raf.step(16);

    const frames = 10;
    const rafCallsBefore = raf.rafSpy.mock.calls.length;
    const cancelCallsBefore = raf.cancelSpy.mock.calls.length;
    const drawsBeforePlayback = clearRect.mock.calls.length;

    for (let i = 1; i <= frames; i++) {
      const timeBefore = screen.getByTestId('playback-time').textContent;
      const drawsBeforeFrame = clearRect.mock.calls.length;
      const rafBeforeFrame = raf.rafSpy.mock.calls.length;

      raf.step(16);

      const expectedTime = (i * 0.016).toFixed(2);
      expect(screen.getByTestId('playback-time').textContent).not.toBe(timeBefore);
      expect(screen.getByTestId('playback-time').textContent).toContain(`${expectedTime}s`);
      expect(screen.getByText(`${expectedTime} s`)).toBeInTheDocument();
      expect(clearRect.mock.calls.length).toBe(drawsBeforeFrame + 1);
      expect(raf.rafSpy.mock.calls.length).toBe(rafBeforeFrame + 1);
    }

    expect(raf.rafSpy.mock.calls.length - rafCallsBefore).toBe(frames);
    expect(raf.cancelSpy.mock.calls.length - cancelCallsBefore).toBe(0);
    expect(clearRect.mock.calls.length - drawsBeforePlayback).toBe(frames);
  });

  it('lazy-loads WorksheetExportModal on demand and closes cleanly via Escape', async () => {
    render(<OscillatorSimulation />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const exportBtn = screen.getByRole('button', { name: /Esporta Scheda/i });
    exportBtn.focus();
    fireEvent.click(exportBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(
      screen.getByText('Scheda Esercizi — Oscillatore Armonico Smorzato'),
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(exportBtn);
  });

  it('does not re-render sibling ParameterSliders across 60 stiffness slider ticks', () => {
    const sliderRendersById = new Map<string, number>();
    const origSliderFn = (
      MemoizedParameterSlider as unknown as { type: (props: ParameterSliderProps) => unknown }
    ).type;
    vi.spyOn(
      MemoizedParameterSlider as unknown as { type: (props: ParameterSliderProps) => unknown },
      'type',
    ).mockImplementation((props: ParameterSliderProps) => {
      sliderRendersById.set(
        props.definition.id,
        (sliderRendersById.get(props.definition.id) ?? 0) + 1,
      );
      return origSliderFn(props);
    });

    render(<OscillatorSimulation />);

    const stiffnessSlider = screen.getByRole('slider', { name: 'Costante elastica' });

    // Reset counters after mount
    sliderRendersById.clear();

    for (let i = 1; i <= 60; i += 1) {
      fireEvent.change(stiffnessSlider, { target: { value: String(16 + i * 0.5) } });
    }

    expect(sliderRendersById.get('stiffness') ?? 0).toBe(60);

    for (const siblingKey of ['mass', 'damping', 'x0', 'v0', 'duration']) {
      expect(sliderRendersById.get(siblingKey) ?? 0).toBe(0);
    }
  });
});
