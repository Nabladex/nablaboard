import { Profiler } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const summaryBuilderCounts = {
  projectile: 0,
  oscillator: 0,
};

vi.mock('./AccessibleCanvasSummary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./AccessibleCanvasSummary')>();
  return {
    ...actual,
    buildProjectileCanvasSummary: (
      ...args: Parameters<typeof actual.buildProjectileCanvasSummary>
    ) => {
      summaryBuilderCounts.projectile += 1;
      return actual.buildProjectileCanvasSummary(...args);
    },
    buildOscillatorCanvasSummary: (
      ...args: Parameters<typeof actual.buildOscillatorCanvasSummary>
    ) => {
      summaryBuilderCounts.oscillator += 1;
      return actual.buildOscillatorCanvasSummary(...args);
    },
  };
});

import { CALCULUS_PRESETS, simulateCalculus } from '../../engine/calculus';
import { simulateOscillator } from '../../engine/oscillator';
import { simulateProjectile } from '../../engine/projectile';
import { CalculusSimulation } from '../../simulations/calculus/CalculusSimulation';
import { OscillatorPlaybackStage } from '../../simulations/oscillator/OscillatorPlaybackStage';
import { OscillatorSimulation } from '../../simulations/oscillator/OscillatorSimulation';
import { ProjectilePlaybackStage } from '../../simulations/projectile/ProjectilePlaybackStage';
import { ProjectileSimulation } from '../../simulations/projectile/ProjectileSimulation';
import { useAppStore } from '../../store/useAppStore';
import {
  AccessibleCanvasSummary,
  buildCalculusCanvasSummary,
  buildOscillatorCanvasSummary,
  buildProjectileCanvasSummary,
  formatSummaryMetric,
  formatSummaryNumber,
  getCalculusConcavityLabel,
} from './AccessibleCanvasSummary';
import { CalculusCanvas } from './CalculusCanvas';
import { OscillatorCanvas } from './OscillatorCanvas';
import { ProjectileCanvas } from './ProjectileCanvas';

const LATEX_TOKEN_PATTERN = /\\[a-zA-Z]+|[{}]/;

function getDescribedByElement(canvas: HTMLElement): HTMLElement {
  const describedById = canvas.getAttribute('aria-describedby');
  expect(describedById).toBeTruthy();
  const summaryEl = document.getElementById(describedById!);
  expect(summaryEl).not.toBeNull();
  return summaryEl!;
}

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

afterEach(() => {
  cleanup();
  useAppStore.setState({ isFullscreen: false });
  summaryBuilderCounts.projectile = 0;
  summaryBuilderCounts.oscillator = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('AccessibleCanvasSummary formatting and summary builders', () => {
  it('formats numbers and units consistently and normalizes -0 and non-finite values', () => {
    expect(formatSummaryNumber(-0.0001, 2)).toBe('0.00');
    expect(formatSummaryNumber(12.345, 2)).toBe('12.35');
    expect(formatSummaryNumber(Number.NaN)).toBe('non definito');
    expect(formatSummaryMetric(9.81, 'm/s')).toBe('9.81 m/s');
    expect(formatSummaryMetric(4.2, '')).toBe('4.20');
    expect(formatSummaryMetric(Number.POSITIVE_INFINITY, 'm')).toBe('non definito');

    expect(getCalculusConcavityLabel(0.5)).toBe('convessa');
    expect(getCalculusConcavityLabel(-0.5)).toBe('concava');
    expect(getCalculusConcavityLabel(0)).toBe('flesso');
    expect(getCalculusConcavityLabel(Number.NaN)).toBe('non definita');
  });

  it('builds natural Italian ProjectileCanvas summary with and without aerodynamic drag and no LaTeX tokens', () => {
    const idealSim = simulateProjectile({
      v0: 25,
      angleDeg: 45,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0,
    });
    const idealSummary = buildProjectileCanvasSummary({
      metrics: idealSim.metrics,
      dragCoeff: 0,
      currentSample: idealSim.samples[0],
    });

    expect(idealSummary).toContain(`Gittata ${formatSummaryMetric(idealSim.metrics.range, 'm')}`);
    expect(idealSummary).toContain(
      `altezza massima Hmax ${formatSummaryMetric(idealSim.metrics.maxHeight, 'm')}`,
    );
    expect(idealSummary).toContain(
      `tempo di volo ${formatSummaryMetric(idealSim.metrics.flightTime, 's')}`,
    );
    expect(idealSummary).toContain(
      `velocità di impatto ${formatSummaryMetric(idealSim.metrics.impactSpeed, 'm/s')}`,
    );
    expect(idealSummary).toContain('Caso ideale senza attrito.');
    expect(idealSummary).toContain('Stato attuale: tempo 0.00 s');
    expect(idealSummary).not.toMatch(LATEX_TOKEN_PATTERN);

    const dragSim = simulateProjectile({
      v0: 25,
      angleDeg: 45,
      y0: 2,
      gravity: 9.81,
      dragCoeff: 0.025,
    });
    const dragSummary = buildProjectileCanvasSummary({
      metrics: dragSim.metrics,
      dragCoeff: 0.025,
      currentSample: null,
    });

    expect(dragSummary).toContain('Attrito aerodinamico attivo (k = 0.025 1/m).');
    expect(dragSummary).not.toContain('Stato attuale:');
    expect(dragSummary).not.toMatch(LATEX_TOKEN_PATTERN);
  });

  it('builds natural Italian OscillatorCanvas summary for time/phase views and all damping regimes', () => {
    const underdamped = simulateOscillator({
      mass: 1,
      stiffness: 16,
      damping: 0.5,
      x0: 1.5,
      v0: 0,
      duration: 10,
    });
    const timeSummary = buildOscillatorCanvasSummary({
      viewMode: 'time',
      metrics: underdamped.metrics,
      currentSample: underdamped.samples[0],
    });

    expect(timeSummary).toContain('Vista nel tempo x(t).');
    expect(timeSummary).toContain('Regime sottocritico');
    expect(timeSummary).toContain(
      `pulsazione naturale ${formatSummaryMetric(underdamped.metrics.naturalOmega, 'rad/s')}`,
    );
    expect(timeSummary).toContain(
      `periodo naturale ${formatSummaryMetric(underdamped.metrics.naturalPeriod, 's')}`,
    );
    expect(timeSummary).toContain(
      `periodo smorzato ${formatSummaryMetric(underdamped.metrics.dampedPeriod!, 's')}`,
    );
    expect(timeSummary).toContain(
      `energia iniziale ${formatSummaryMetric(underdamped.metrics.initialEnergy, 'J')}`,
    );
    expect(timeSummary).toContain('Stato attuale: tempo 0.00 s, posizione x = 1.50 m, velocità v = 0.00 m/s.');
    expect(timeSummary).not.toMatch(LATEX_TOKEN_PATTERN);

    const overdamped = simulateOscillator({
      mass: 1,
      stiffness: 16,
      damping: 12,
      x0: 1,
      v0: 0,
      duration: 10,
    });
    const phaseSummary = buildOscillatorCanvasSummary({
      viewMode: 'phase',
      metrics: overdamped.metrics,
      currentSample: overdamped.samples[0],
    });

    expect(phaseSummary).toContain('Vista ritratto di fase v rispetto a x.');
    expect(phaseSummary).toContain('Regime sovracritico');
    expect(phaseSummary).not.toContain('periodo smorzato');
    expect(phaseSummary).not.toMatch(LATEX_TOKEN_PATTERN);
  });

  it('builds natural Italian CalculusCanvas summary with concavity, layers, Riemann area, and exact integral', () => {
    const sim = simulateCalculus({
      ...CALCULUS_PRESETS[0].params,
      riemannMethod: 'trapezoid',
      riemannCount: 12,
    });
    const summary = buildCalculusCanvasSummary({
      params: sim.params,
      tangent: sim.tangent,
      integral: sim.integral,
      secondDerivative: 2,
      showTangent: true,
      showRiemann: true,
      showDerivative: true,
    });

    expect(summary).toContain(`Punto x₀ = ${formatSummaryNumber(sim.tangent.x0)}`);
    expect(summary).toContain(`f(x₀) = ${formatSummaryNumber(sim.tangent.y0)}`);
    expect(summary).toContain(`pendenza f'(x₀) = ${formatSummaryNumber(sim.tangent.slope)}`);
    expect(summary).toContain('concavità convessa.');
    expect(summary).toContain(
      "Livelli visivi attivi: funzione f(x), retta tangente, partizioni di Riemann, derivata f'(x).",
    );
    expect(summary).toContain(
      `Metodo di Riemann: trapezi (n = 12), area approssimata Sₙ = ${formatSummaryNumber(sim.integral.approximateArea)}, integrale esatto = ${formatSummaryNumber(sim.integral.exactArea)}.`,
    );
    expect(summary).not.toMatch(LATEX_TOKEN_PATTERN);
  });
});

describe('AccessibleCanvasSummary throttling and flush behavior', () => {
  it('renders sr-only container with stable id and no aria-live attribute', () => {
    render(<AccessibleCanvasSummary id="canvas-summary-test" summary="Sommario iniziale" />);

    const summaryEl = document.getElementById('canvas-summary-test');
    expect(summaryEl).not.toBeNull();
    expect(summaryEl).toHaveClass('sr-only');
    expect(summaryEl).not.toHaveAttribute('aria-live');
    expect(summaryEl).toHaveTextContent('Sommario iniziale');
  });

  it('throttles 60fps updates to at most once per second while playing and flushes immediately on pause or flushKey change', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const { rerender, unmount } = render(
      <AccessibleCanvasSummary
        id="throttled-summary"
        summary="Frame 0"
        isPlaying={false}
        flushKey="params-v1"
      />,
    );

    const summaryEl = document.getElementById('throttled-summary')!;
    expect(summaryEl).toHaveTextContent('Frame 0');

    // Start 60fps playback: 30 frames (~480ms) should NOT mutate the DOM yet
    for (let frame = 1; frame <= 30; frame++) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
      rerender(
        <AccessibleCanvasSummary
          id="throttled-summary"
          summary={`Frame ${frame}`}
          isPlaying
          flushKey="params-v1"
        />,
      );
    }
    expect(summaryEl).toHaveTextContent('Frame 0');

    // Advance past the 1000ms throttle window -> trailing update commits latest frame once
    act(() => {
      vi.advanceTimersByTime(520);
    });
    expect(summaryEl).toHaveTextContent('Frame 30');

    // Next rapid frames within the second throttle window stay held until pause
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender(
      <AccessibleCanvasSummary
        id="throttled-summary"
        summary="Frame 36"
        isPlaying
        flushKey="params-v1"
      />,
    );
    expect(summaryEl).toHaveTextContent('Frame 30');

    // Pausing flushes immediately without waiting for the 1000ms timer
    rerender(
      <AccessibleCanvasSummary
        id="throttled-summary"
        summary="Frame 36"
        isPlaying={false}
        flushKey="params-v1"
      />,
    );
    expect(summaryEl).toHaveTextContent('Frame 36');

    // Resume playback, then change flushKey (e.g. parameter or viewMode change) -> immediate flush
    act(() => {
      vi.advanceTimersByTime(50);
    });
    rerender(
      <AccessibleCanvasSummary
        id="throttled-summary"
        summary="Frame 39"
        isPlaying
        flushKey="params-v1"
      />,
    );
    expect(summaryEl).toHaveTextContent('Frame 36');

    rerender(
      <AccessibleCanvasSummary
        id="throttled-summary"
        summary="Nuovi parametri"
        isPlaying
        flushKey="params-v2"
      />,
    );
    expect(summaryEl).toHaveTextContent('Nuovi parametri');

    // Pending timers clean up cleanly on unmount
    act(() => {
      vi.advanceTimersByTime(50);
    });
    rerender(
      <AccessibleCanvasSummary
        id="throttled-summary"
        summary="Pending unmount frame"
        isPlaying
        flushKey="params-v2"
      />,
    );
    unmount();
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(1500);
      });
    }).not.toThrow();
  });

  it('React Profiler regression: 60 paused updates and 60 flushKey updates each produce at most 60 commits', () => {
    let commitCount = 0;

    const { rerender } = render(
      <Profiler
        id="accessible-canvas-summary-profiler"
        onRender={() => {
          commitCount += 1;
        }}
      >
        <AccessibleCanvasSummary
          id="profiler-summary"
          summary="Initial"
          isPlaying={false}
          flushKey="key-0"
        />
      </Profiler>,
    );

    const summaryEl = document.getElementById('profiler-summary')!;
    expect(summaryEl).toHaveTextContent('Initial');

    // 60 paused updates -> at most 60 commits (1 commit per update, down from 180)
    commitCount = 0;
    for (let i = 1; i <= 60; i += 1) {
      rerender(
        <Profiler
          id="accessible-canvas-summary-profiler"
          onRender={() => {
            commitCount += 1;
          }}
        >
          <AccessibleCanvasSummary
            id="profiler-summary"
            summary={`Paused update ${i}`}
            isPlaying={false}
            flushKey="key-0"
          />
        </Profiler>,
      );
    }
    expect(commitCount).toBeLessThanOrEqual(60);
    expect(summaryEl).toHaveTextContent('Paused update 60');

    // 60 flushKey updates during playback -> at most 60 commits (1 commit per update, down from 120)
    commitCount = 0;
    for (let i = 1; i <= 60; i += 1) {
      rerender(
        <Profiler
          id="accessible-canvas-summary-profiler"
          onRender={() => {
            commitCount += 1;
          }}
        >
          <AccessibleCanvasSummary
            id="profiler-summary"
            summary={`FlushKey update ${i}`}
            isPlaying
            flushKey={`key-${i}`}
          />
        </Profiler>,
      );
    }
    expect(commitCount).toBeLessThanOrEqual(60);
    expect(summaryEl).toHaveTextContent('FlushKey update 60');
  });

  it('evaluates lazy getSummary once per throttleMs window during 60fps playback and flushes immediately on pause, paused seek, and flushKey change', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    let currentText = 'Frame 0';
    const getSummary = vi.fn(() => currentText);

    const { rerender, unmount } = render(
      <AccessibleCanvasSummary
        id="lazy-summary"
        getSummary={() => getSummary()}
        isPlaying={false}
        flushKey="params-v1"
      />,
    );

    const summaryEl = document.getElementById('lazy-summary')!;
    expect(summaryEl).toHaveTextContent('Frame 0');
    expect(getSummary).toHaveBeenCalledTimes(1);

    // Seek while paused flushes immediately and keeps displayed state synced
    currentText = 'Paused seek 0.50s';
    rerender(
      <AccessibleCanvasSummary
        id="lazy-summary"
        getSummary={() => getSummary()}
        isPlaying={false}
        flushKey="params-v1"
      />,
    );
    expect(summaryEl).toHaveTextContent('Paused seek 0.50s');
    expect(getSummary).toHaveBeenCalledTimes(2);

    // Start 60fps playback: must NOT revert to 'Frame 0' and must NOT invoke getSummary per frame
    getSummary.mockClear();
    for (let frame = 1; frame <= 30; frame++) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
      currentText = `Frame ${frame}`;
      rerender(
        <AccessibleCanvasSummary
          id="lazy-summary"
          getSummary={() => getSummary()}
          isPlaying
          flushKey="params-v1"
        />,
      );
    }
    expect(summaryEl).toHaveTextContent('Paused seek 0.50s');
    expect(getSummary).toHaveBeenCalledTimes(0);

    // Advance past the 1000ms throttle window -> timer fires once and evaluates latest summary
    act(() => {
      vi.advanceTimersByTime(520);
    });
    expect(summaryEl).toHaveTextContent('Frame 30');
    expect(getSummary).toHaveBeenCalledTimes(1);

    // Second consecutive throttle window at 60fps -> still only 1 call at 2000ms
    getSummary.mockClear();
    for (let frame = 31; frame <= 90; frame++) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
      currentText = `Frame ${frame}`;
      rerender(
        <AccessibleCanvasSummary
          id="lazy-summary"
          getSummary={() => getSummary()}
          isPlaying
          flushKey="params-v1"
        />,
      );
    }
    expect(summaryEl).toHaveTextContent('Frame 30');
    expect(getSummary).toHaveBeenCalledTimes(0);

    act(() => {
      vi.advanceTimersByTime(40);
    });
    expect(summaryEl).toHaveTextContent('Frame 90');
    expect(getSummary).toHaveBeenCalledTimes(1);

    // Advance 100ms into next window, then pause -> immediate flush
    getSummary.mockClear();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    currentText = 'Frame 96';
    rerender(
      <AccessibleCanvasSummary
        id="lazy-summary"
        getSummary={() => getSummary()}
        isPlaying
        flushKey="params-v1"
      />,
    );
    expect(summaryEl).toHaveTextContent('Frame 90');
    expect(getSummary).toHaveBeenCalledTimes(0);

    rerender(
      <AccessibleCanvasSummary
        id="lazy-summary"
        getSummary={() => getSummary()}
        isPlaying={false}
        flushKey="params-v1"
      />,
    );
    expect(summaryEl).toHaveTextContent('Frame 96');
    expect(getSummary).toHaveBeenCalledTimes(1);

    // Resume playback, then change flushKey -> immediate flush, and playback continues throttling
    getSummary.mockClear();
    act(() => {
      vi.advanceTimersByTime(50);
    });
    currentText = 'Frame 99';
    rerender(
      <AccessibleCanvasSummary
        id="lazy-summary"
        getSummary={() => getSummary()}
        isPlaying
        flushKey="params-v1"
      />,
    );
    expect(summaryEl).toHaveTextContent('Frame 96');
    expect(getSummary).toHaveBeenCalledTimes(0);

    currentText = 'Nuovi parametri';
    rerender(
      <AccessibleCanvasSummary
        id="lazy-summary"
        getSummary={() => getSummary()}
        isPlaying
        flushKey="params-v2"
      />,
    );
    expect(summaryEl).toHaveTextContent('Nuovi parametri');
    expect(getSummary).toHaveBeenCalledTimes(1);

    // Continued playback after flushKey change still fires on the next 1000ms tick
    getSummary.mockClear();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    currentText = 'Post-flush frame';
    rerender(
      <AccessibleCanvasSummary
        id="lazy-summary"
        getSummary={() => getSummary()}
        isPlaying
        flushKey="params-v2"
      />,
    );
    expect(summaryEl).toHaveTextContent('Nuovi parametri');
    expect(getSummary).toHaveBeenCalledTimes(0);

    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(summaryEl).toHaveTextContent('Post-flush frame');
    expect(getSummary).toHaveBeenCalledTimes(1);

    unmount();
    getSummary.mockClear();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(getSummary).toHaveBeenCalledTimes(0);
  });

  it('React Profiler regression with lazy getSummary: 60 paused updates and 60 flushKey updates each produce at most 60 commits', () => {
    let commitCount = 0;

    const { rerender } = render(
      <Profiler
        id="lazy-summary-profiler"
        onRender={() => {
          commitCount += 1;
        }}
      >
        <AccessibleCanvasSummary
          id="lazy-profiler-summary"
          getSummary={() => 'Initial'}
          isPlaying={false}
          flushKey="key-0"
        />
      </Profiler>,
    );

    const summaryEl = document.getElementById('lazy-profiler-summary')!;
    expect(summaryEl).toHaveTextContent('Initial');

    commitCount = 0;
    for (let i = 1; i <= 60; i += 1) {
      rerender(
        <Profiler
          id="lazy-summary-profiler"
          onRender={() => {
            commitCount += 1;
          }}
        >
          <AccessibleCanvasSummary
            id="lazy-profiler-summary"
            getSummary={() => `Paused lazy ${i}`}
            isPlaying={false}
            flushKey="key-0"
          />
        </Profiler>,
      );
    }
    expect(commitCount).toBeLessThanOrEqual(60);
    expect(summaryEl).toHaveTextContent('Paused lazy 60');

    commitCount = 0;
    for (let i = 1; i <= 60; i += 1) {
      rerender(
        <Profiler
          id="lazy-summary-profiler"
          onRender={() => {
            commitCount += 1;
          }}
        >
          <AccessibleCanvasSummary
            id="lazy-profiler-summary"
            getSummary={() => `FlushKey lazy ${i}`}
            isPlaying
            flushKey={`key-${i}`}
          />
        </Profiler>,
      );
    }
    expect(commitCount).toBeLessThanOrEqual(60);
    expect(summaryEl).toHaveTextContent('FlushKey lazy 60');
  });
});

describe('Canvas aria-describedby linkage and playback stage integration', () => {
  it('links ProjectileCanvas foreground canvas via aria-describedby and throttles during playback in ProjectilePlaybackStage', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const raf = createRafHarness();

    const params = { v0: 25, angleDeg: 45, y0: 0, gravity: 9.81, dragCoeff: 0 };
    const sim = simulateProjectile(params);

    render(
      <ProjectilePlaybackStage
        samples={sim.samples}
        idealSamples={sim.samples}
        metrics={sim.metrics}
        duration={sim.metrics.flightTime}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        showVelocityVectors
        showPeakMarker
        showIdealTrajectory
        resetVersion={0}
      />,
    );

    const canvas = screen.getByRole('img', {
      name: 'Grafico interattivo della traiettoria del moto parabolico',
    });
    const summaryEl = getDescribedByElement(canvas);
    expect(summaryEl).not.toHaveAttribute('aria-live');
    expect(summaryEl.textContent).toContain('Gittata');
    expect(summaryEl.textContent).toContain('Hmax');
    expect(summaryEl.textContent).toContain('tempo 0.00 s');

    // Start playback
    fireEvent.click(screen.getByRole('button', { name: /Play simulazione/i }));
    // Initial rAF tick sets baseline timestamp, second rAF tick advances currentTime by 0.20s
    raf.step(16);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    raf.step(200);
    // Still throttled (< 1000ms)
    expect(summaryEl.textContent).toContain('tempo 0.00 s');

    // Pause -> flushes immediately to exact currentTime (~0.20 s)
    fireEvent.click(screen.getByRole('button', { name: /Pausa simulazione/i }));
    expect(summaryEl.textContent).toContain('tempo 0.20 s');

    // Reset -> flushes immediately back to 0.00 s
    fireEvent.click(screen.getByRole('button', { name: /Riavvia simulazione/i }));
    expect(summaryEl.textContent).toContain('tempo 0.00 s');
  });

  it('links OscillatorCanvas foreground canvas via aria-describedby and flushes on viewMode switch and pause in OscillatorPlaybackStage', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const raf = createRafHarness();

    const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 10 };
    const sim = simulateOscillator(params);

    const { rerender } = render(
      <OscillatorPlaybackStage
        samples={sim.samples}
        metrics={sim.metrics}
        duration={params.duration}
        mass={params.mass}
        stiffness={params.stiffness}
        damping={params.damping}
        x0={params.x0}
        v0={params.v0}
        viewMode="time"
        theme="paper"
        showVelocityVector
        showEnvelope
        resetVersion={0}
      />,
    );

    const canvas = screen.getByRole('img', {
      name: /Animazione massa-molla e grafico dello spostamento x\(t\)/i,
    });
    const summaryEl = getDescribedByElement(canvas);
    expect(summaryEl.textContent).toContain('Vista nel tempo x(t).');
    expect(summaryEl.textContent).toContain('Regime sottocritico');
    expect(summaryEl.textContent).toContain('tempo 0.00 s');

    // Play for 250ms (within 1s throttle window)
    fireEvent.click(screen.getByRole('button', { name: /Play simulazione/i }));
    raf.step(16);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    raf.step(250);
    expect(summaryEl.textContent).toContain('tempo 0.00 s');

    // Switching viewMode while playing flushes immediately via flushKey
    rerender(
      <OscillatorPlaybackStage
        samples={sim.samples}
        metrics={sim.metrics}
        duration={params.duration}
        mass={params.mass}
        stiffness={params.stiffness}
        damping={params.damping}
        x0={params.x0}
        v0={params.v0}
        viewMode="phase"
        theme="paper"
        showVelocityVector
        showEnvelope
        resetVersion={0}
      />,
    );
    expect(summaryEl.textContent).toContain('Vista ritratto di fase v rispetto a x.');
    expect(summaryEl.textContent).toContain('tempo 0.25 s');
  });

  it('links CalculusCanvas via aria-describedby while keeping slider semantics intact', () => {
    const sim = simulateCalculus({ ...CALCULUS_PRESETS[0].params, xPoint: 1.5 });
    const onChangeXPoint = vi.fn();

    const { rerender } = render(
      <CalculusCanvas
        simulation={sim}
        theme="paper"
        showTangent
        showRiemann
        showDerivative={false}
        onChangeXPoint={onChangeXPoint}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' });
    expect(slider).toHaveAttribute('aria-valuenow', '1.5');
    const summaryEl = getDescribedByElement(slider);
    expect(summaryEl.textContent).toContain('Punto x₀ = 1.50');
    expect(summaryEl.textContent).toContain(`f(x₀) = ${formatSummaryNumber(sim.tangent.y0)}`);
    expect(summaryEl.textContent).toContain('concavità');
    expect(summaryEl.textContent).toContain('area approssimata Sₙ');
    expect(summaryEl.textContent).toContain('integrale esatto');
    expect(summaryEl.textContent).not.toContain("derivata f'(x)");

    // Toggling showDerivative updates summary immediately
    rerender(
      <CalculusCanvas
        simulation={sim}
        theme="paper"
        showTangent
        showRiemann
        showDerivative
        onChangeXPoint={onChangeXPoint}
      />,
    );
    expect(summaryEl.textContent).toContain("derivata f'(x)");
  });

  it('throttles AccessibleCanvasSummary during active CalculusCanvas pointer drag and flushes immediately on pointer release', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const initialSim = simulateCalculus({ ...CALCULUS_PRESETS[0].params, xPoint: 0 });
    const onChangeXPoint = vi.fn();

    const { rerender } = render(
      <CalculusCanvas
        simulation={initialSim}
        theme="paper"
        showTangent
        showRiemann
        showDerivative={false}
        onChangeXPoint={onChangeXPoint}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' });
    const summaryEl = getDescribedByElement(slider);
    expect(summaryEl.textContent).toContain('Punto x₀ = 0.00');

    // Start dragging
    fireEvent.pointerDown(slider, { pointerId: 1, clientX: 360, clientY: 200 });

    // Rapid summary updates within the 1000ms throttle window should stay throttled
    act(() => {
      vi.advanceTimersByTime(200);
    });
    const midDragSim = simulateCalculus({ ...CALCULUS_PRESETS[0].params, xPoint: 1.5 });
    rerender(
      <CalculusCanvas
        simulation={midDragSim}
        theme="paper"
        showTangent
        showRiemann
        showDerivative={false}
        onChangeXPoint={onChangeXPoint}
      />,
    );
    expect(summaryEl.textContent).toContain('Punto x₀ = 0.00');

    // Releasing pointer sets isDragging=false and flushes the latest summary immediately
    fireEvent.pointerUp(slider, { pointerId: 1, clientX: 420, clientY: 200 });
    expect(summaryEl.textContent).toContain('Punto x₀ = 1.50');
  });

  it('supports standalone ProjectileCanvas and OscillatorCanvas callers without passing isPlaying', () => {
    const proj = simulateProjectile({
      v0: 20,
      angleDeg: 30,
      y0: 0,
      gravity: 9.81,
      dragCoeff: 0,
    });
    render(
      <ProjectileCanvas
        samples={proj.samples}
        metrics={proj.metrics}
        currentTime={0}
        y0={0}
        dragCoeff={0}
        theme="paper"
      />,
    );
    const projCanvas = screen.getByRole('img', {
      name: 'Grafico interattivo della traiettoria del moto parabolico',
    });
    expect(getDescribedByElement(projCanvas).textContent).toContain('Gittata');
    cleanup();

    const osc = simulateOscillator({
      mass: 1,
      stiffness: 10,
      damping: 0,
      x0: 1,
      v0: 0,
      duration: 5,
    });
    render(
      <OscillatorCanvas
        samples={osc.samples}
        metrics={osc.metrics}
        currentTime={0}
        duration={5}
        mass={1}
        stiffness={10}
        damping={0}
        x0={1}
        v0={0}
        viewMode="time"
        theme="paper"
      />,
    );
    const oscCanvas = screen.getByRole('img', {
      name: /Animazione massa-molla e grafico dello spostamento x\(t\)/i,
    });
    expect(getDescribedByElement(oscCanvas).textContent).toContain('Regime non smorzato');
  });

  it('calls buildProjectileCanvasSummary at most once per second during 60fps ProjectileCanvas playback and handles empty/out-of-range samples', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const params = { v0: 25, angleDeg: 45, y0: 0, gravity: 9.81, dragCoeff: 0 };
    const sim = simulateProjectile(params);

    summaryBuilderCounts.projectile = 0;
    const { rerender } = render(
      <ProjectileCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={0}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        isPlaying={false}
      />,
    );

    const canvas = screen.getByRole('img', {
      name: 'Grafico interattivo della traiettoria del moto parabolico',
    });
    const summaryEl = getDescribedByElement(canvas);
    expect(summaryEl.textContent).toContain('tempo 0.00 s');
    expect(summaryBuilderCounts.projectile).toBe(1);

    // Simulate 60fps playback for 1 full second (60 frames at 16ms = 960ms, then +40ms = 1000ms)
    summaryBuilderCounts.projectile = 0;
    for (let frame = 1; frame <= 60; frame++) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={frame * 0.016}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          isPlaying
        />,
      );
    }
    expect(summaryBuilderCounts.projectile).toBe(0);
    expect(summaryEl.textContent).toContain('tempo 0.00 s');

    act(() => {
      vi.advanceTimersByTime(40);
    });
    expect(summaryBuilderCounts.projectile).toBe(1);
    expect(summaryEl.textContent).toContain('tempo 0.96 s');

    // Out-of-range currentTime (< t[0] and > t[last]) and empty samples while paused
    rerender(
      <ProjectileCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={-1}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        isPlaying={false}
      />,
    );
    expect(summaryEl.textContent).toContain('tempo 0.00 s');

    rerender(
      <ProjectileCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={sim.metrics.flightTime + 5}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        isPlaying={false}
      />,
    );
    const lastSample = sim.samples[sim.samples.length - 1];
    expect(summaryEl.textContent).toContain(`tempo ${formatSummaryMetric(lastSample.t, 's')}`);

    rerender(
      <ProjectileCanvas
        samples={[]}
        metrics={sim.metrics}
        currentTime={0}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        isPlaying={false}
      />,
    );
    expect(summaryEl.textContent).not.toContain('Stato attuale:');
  });

  it('calls buildOscillatorCanvasSummary at most once per second during 60fps OscillatorCanvas playback', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 10 };
    const sim = simulateOscillator(params);

    summaryBuilderCounts.oscillator = 0;
    const { rerender } = render(
      <OscillatorCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={0}
        duration={params.duration}
        mass={params.mass}
        stiffness={params.stiffness}
        damping={params.damping}
        x0={params.x0}
        v0={params.v0}
        viewMode="time"
        theme="paper"
        isPlaying={false}
      />,
    );

    const canvas = screen.getByRole('img', {
      name: /Animazione massa-molla e grafico dello spostamento x\(t\)/i,
    });
    const summaryEl = getDescribedByElement(canvas);
    expect(summaryEl.textContent).toContain('tempo 0.00 s');
    expect(summaryBuilderCounts.oscillator).toBe(1);

    // 60 frames over 960ms -> 0 formatting calls during the throttle window
    summaryBuilderCounts.oscillator = 0;
    for (let frame = 1; frame <= 60; frame++) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
      rerender(
        <OscillatorCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={frame * 0.016}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="time"
          theme="paper"
          isPlaying
        />,
      );
    }
    expect(summaryBuilderCounts.oscillator).toBe(0);
    expect(summaryEl.textContent).toContain('tempo 0.00 s');

    act(() => {
      vi.advanceTimersByTime(40);
    });
    expect(summaryBuilderCounts.oscillator).toBe(1);
    expect(summaryEl.textContent).toContain('tempo 0.96 s');
  });
});

describe('Fullscreen mode accessibility across all three simulations', () => {
  it('exposes non-empty Italian summary via aria-describedby when ProjectileSimulation is in fullscreen', () => {
    useAppStore.setState({ isFullscreen: true });
    render(<ProjectileSimulation />);

    // Metriche & Formule Live is unmounted in fullscreen
    expect(screen.queryByTestId('metric-range')).toBeNull();

    const canvas = screen.getByRole('img', {
      name: 'Grafico interattivo della traiettoria del moto parabolico',
    });
    const summaryEl = getDescribedByElement(canvas);
    expect(summaryEl.textContent).toMatch(/Gittata \d+\.\d{2} m/);
    expect(summaryEl.textContent).toMatch(/Hmax \d+\.\d{2} m/);
    expect(summaryEl.textContent).toMatch(/tempo di volo \d+\.\d{2} s/);
  });

  it('exposes non-empty Italian summary via aria-describedby when OscillatorSimulation is in fullscreen', () => {
    useAppStore.setState({ isFullscreen: true });
    render(<OscillatorSimulation />);

    // Metriche & Formule Live is unmounted in fullscreen
    expect(screen.queryByTestId('metric-omega0')).toBeNull();

    const canvas = screen.getByRole('img', {
      name: /Animazione massa-molla e grafico dello spostamento x\(t\)/i,
    });
    const summaryEl = getDescribedByElement(canvas);
    expect(summaryEl.textContent).toContain('Vista nel tempo x(t).');
    expect(summaryEl.textContent).toMatch(/pulsazione naturale \d+\.\d{2} rad\/s/);
    expect(summaryEl.textContent).toMatch(/energia iniziale \d+\.\d{2} J/);
  });

  it('exposes non-empty Italian summary via aria-describedby when CalculusSimulation is in fullscreen', () => {
    useAppStore.setState({ isFullscreen: true });
    render(<CalculusSimulation />);

    // Metriche & Formule Live is unmounted in fullscreen
    expect(screen.queryByTestId('metric-fx0')).toBeNull();

    const slider = screen.getByRole('slider', { name: 'Punto di tangenza x₀ sul grafico' });
    const summaryEl = getDescribedByElement(slider);
    expect(summaryEl.textContent).toMatch(/Punto x₀ = -?\d+\.\d{2}/);
    expect(summaryEl.textContent).toMatch(/f\(x₀\) = -?\d+\.\d{2}/);
    expect(summaryEl.textContent).toMatch(/area approssimata Sₙ = -?\d+\.\d{2}/);
    expect(summaryEl.textContent).toMatch(/integrale esatto = -?\d+\.\d{2}/);
  });
});
