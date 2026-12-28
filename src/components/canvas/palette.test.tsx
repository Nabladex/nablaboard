import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CALCULUS_PRESETS,
  computeTangentLine,
  simulateCalculus,
  type CalculusSimulationResult,
} from '../../engine/calculus';
import { simulateOscillator } from '../../engine/oscillator';
import { sampleIdealTrajectory, simulateProjectile } from '../../engine/projectile';
import { applyThemeToDocument, type ThemeMode } from '../../store/useAppStore';
import {
  CalculusCanvas,
  OscillatorCanvas,
  ProjectileCanvas,
  readCanvasPalette,
  useCanvasPalette,
  type CanvasPalette,
} from './index';
import { FALLBACK_PALETTES } from './palette';

function installCanvas2DMock() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const base: Record<string, unknown> = {
      measureText: vi.fn(() => ({ width: 24 })),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    };
    return new Proxy(base, {
      get(target, prop: string) {
        if (!(prop in target)) {
          target[prop] = vi.fn();
        }
        return target[prop];
      },
    }) as unknown as CanvasRenderingContext2D;
  });
}

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('readCanvasPalette and useCanvasPalette', () => {
  it('reads all 13 --nb-* CSS custom properties and trims values', () => {
    const customVars: Record<string, string> = {
      '--nb-surface': '  #101112  ',
      '--nb-surface-muted': '#202122',
      '--nb-text': '#303132',
      '--nb-text-muted': '#404142',
      '--nb-accent': '#505152',
      '--nb-accent-soft': 'rgba(80, 81, 82, 0.2)',
      '--nb-accent-secondary': '#606162',
      '--nb-accent-secondary-soft': 'rgba(96, 97, 98, 0.2)',
      '--nb-border': '#707172',
      '--nb-border-strong': '#808182',
      '--nb-axis-stroke': '#909192',
      '--nb-grid-major': 'rgba(1, 2, 3, 0.3)',
      '--nb-grid-minor': 'rgba(1, 2, 3, 0.1)',
    };

    for (const [key, value] of Object.entries(customVars)) {
      document.documentElement.style.setProperty(key, value);
    }

    const palette = readCanvasPalette('paper');
    expect(palette).toEqual<CanvasPalette>({
      surface: '#101112',
      surfaceMuted: '#202122',
      text: '#303132',
      textMuted: '#404142',
      accent: '#505152',
      accentSoft: 'rgba(80, 81, 82, 0.2)',
      accentSecondary: '#606162',
      accentSecondarySoft: 'rgba(96, 97, 98, 0.2)',
      border: '#707172',
      borderStrong: '#808182',
      axisStroke: '#909192',
      gridMajor: 'rgba(1, 2, 3, 0.3)',
      gridMinor: 'rgba(1, 2, 3, 0.1)',
    });
  });

  it('falls back to FALLBACK_PALETTES for missing or blank CSS variables', () => {
    expect(readCanvasPalette('paper')).toEqual(FALLBACK_PALETTES.paper);
    expect(readCanvasPalette('chalkboard')).toEqual(FALLBACK_PALETTES.chalkboard);
    expect(FALLBACK_PALETTES.paper.axisStroke).toBe('#64748b');
    expect(FALLBACK_PALETTES.chalkboard.axisStroke).toBe('#7f948d');

    document.documentElement.style.setProperty('--nb-accent', '   ');
    document.documentElement.style.setProperty('--nb-surface', '#fafafa');
    const partial = readCanvasPalette('paper');
    expect(partial.accent).toBe(FALLBACK_PALETTES.paper.accent);
    expect(partial.surface).toBe('#fafafa');
  });

  it('returns fallback palette when window or document is unavailable (SSR guard)', () => {
    vi.stubGlobal('window', undefined);
    expect(readCanvasPalette('chalkboard')).toBe(FALLBACK_PALETTES.chalkboard);
  });

  it('memoizes palette by theme and re-reads styles when theme toggles', () => {
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');
    const observed: CanvasPalette[] = [];

    function Harness({ theme, tick }: { theme: ThemeMode; tick: number }) {
      const palette = useCanvasPalette(theme);
      observed.push(palette);
      return <div data-tick={tick} />;
    }

    applyThemeToDocument('paper');
    document.documentElement.style.setProperty('--nb-accent', '#112233');
    const { rerender } = render(<Harness theme="paper" tick={0} />);
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);
    expect(observed[0].accent).toBe('#112233');

    rerender(<Harness theme="paper" tick={1} />);
    rerender(<Harness theme="paper" tick={2} />);
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);
    expect(observed[1]).toBe(observed[0]);
    expect(observed[2]).toBe(observed[0]);

    applyThemeToDocument('chalkboard');
    document.documentElement.style.setProperty('--nb-accent', '#445566');
    rerender(<Harness theme="chalkboard" tick={3} />);
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(2);
    expect(observed[3]).not.toBe(observed[0]);
    expect(observed[3].accent).toBe('#445566');
  });
});

describe('canvas palette lookup memoization across 120 simulated frames', () => {
  const FRAME_COUNT = 120;

  it('ProjectileCanvas performs 1 getComputedStyle call per theme across 120 currentTime frames', () => {
    installCanvas2DMock();
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');

    const params = { v0: 30, angleDeg: 45, y0: 2, gravity: 9.81, dragCoeff: 0.02 };
    const sim = simulateProjectile(params);
    const idealSamples = sampleIdealTrajectory({ ...params, dragCoeff: 0 }, 80);

    const { rerender } = render(
      <ProjectileCanvas
        samples={sim.samples}
        idealSamples={idealSamples}
        metrics={sim.metrics}
        currentTime={0}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
      />,
    );

    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);

    for (let frame = 1; frame <= FRAME_COUNT; frame++) {
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          idealSamples={idealSamples}
          metrics={sim.metrics}
          currentTime={(frame / FRAME_COUNT) * sim.metrics.flightTime}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
        />,
      );
    }
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);

    applyThemeToDocument('chalkboard');
    rerender(
      <ProjectileCanvas
        samples={sim.samples}
        idealSamples={idealSamples}
        metrics={sim.metrics}
        currentTime={sim.metrics.flightTime}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="chalkboard"
      />,
    );
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(2);

    applyThemeToDocument('paper');
    rerender(
      <ProjectileCanvas
        samples={sim.samples}
        idealSamples={idealSamples}
        metrics={sim.metrics}
        currentTime={sim.metrics.flightTime}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
      />,
    );
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(3);
  });

  it('OscillatorCanvas performs 1 getComputedStyle call per theme across 120 currentSample frames', () => {
    installCanvas2DMock();
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');

    const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 10 };
    const sim = simulateOscillator(params);

    const { rerender } = render(
      <OscillatorCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={0}
        currentSample={sim.samples[0]}
        duration={params.duration}
        mass={params.mass}
        stiffness={params.stiffness}
        damping={params.damping}
        x0={params.x0}
        v0={params.v0}
        viewMode="time"
        theme="paper"
      />,
    );

    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);

    for (let frame = 1; frame <= FRAME_COUNT; frame++) {
      const sample = sim.samples[Math.floor((frame / FRAME_COUNT) * (sim.samples.length - 1))];
      rerender(
        <OscillatorCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={sample.t}
          currentSample={sample}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="time"
          theme="paper"
        />,
      );
    }
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);

    applyThemeToDocument('chalkboard');
    const lastSample = sim.samples[sim.samples.length - 1];
    rerender(
      <OscillatorCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={lastSample.t}
        currentSample={lastSample}
        duration={params.duration}
        mass={params.mass}
        stiffness={params.stiffness}
        damping={params.damping}
        x0={params.x0}
        v0={params.v0}
        viewMode="time"
        theme="chalkboard"
      />,
    );
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(2);

    applyThemeToDocument('paper');
    rerender(
      <OscillatorCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={lastSample.t}
        currentSample={lastSample}
        duration={params.duration}
        mass={params.mass}
        stiffness={params.stiffness}
        damping={params.damping}
        x0={params.x0}
        v0={params.v0}
        viewMode="time"
        theme="paper"
      />,
    );
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(3);
  });

  it('CalculusCanvas performs 1 getComputedStyle call per theme across 120 simulation updates', () => {
    installCanvas2DMock();
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');

    const baseSim = simulateCalculus(CALCULUS_PRESETS[0].params);

    const { rerender } = render(
      <CalculusCanvas simulation={baseSim} theme="paper" minXPoint={-5} maxXPoint={5} />,
    );

    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);

    let latestSim: CalculusSimulationResult = baseSim;
    for (let frame = 1; frame <= FRAME_COUNT; frame++) {
      const nextX = -4 + (frame / FRAME_COUNT) * 8;
      const nextParams = { ...baseSim.params, xPoint: nextX };
      latestSim = {
        ...baseSim,
        params: nextParams,
        tangent: computeTangentLine(nextParams),
      };
      rerender(
        <CalculusCanvas simulation={latestSim} theme="paper" minXPoint={-5} maxXPoint={5} />,
      );
    }
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(1);

    applyThemeToDocument('chalkboard');
    rerender(
      <CalculusCanvas simulation={latestSim} theme="chalkboard" minXPoint={-5} maxXPoint={5} />,
    );
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(2);

    applyThemeToDocument('paper');
    rerender(
      <CalculusCanvas simulation={latestSim} theme="paper" minXPoint={-5} maxXPoint={5} />,
    );
    expect(getComputedStyleSpy).toHaveBeenCalledTimes(3);
  });
});
