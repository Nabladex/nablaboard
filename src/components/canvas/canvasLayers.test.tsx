import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const helperCounts = {
  findPeakSample: 0,
  computeMaxSpeed: 0,
};

vi.mock('./trajectoryBuffers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./trajectoryBuffers')>();
  return {
    ...actual,
    findPeakSample: (...args: Parameters<typeof actual.findPeakSample>) => {
      helperCounts.findPeakSample += 1;
      return actual.findPeakSample(...args);
    },
    computeMaxSpeed: (...args: Parameters<typeof actual.computeMaxSpeed>) => {
      helperCounts.computeMaxSpeed += 1;
      return actual.computeMaxSpeed(...args);
    },
  };
});

import { simulateOscillator } from '../../engine/oscillator';
import { sampleIdealTrajectory, simulateProjectile } from '../../engine/projectile';
import { OscillatorCanvas } from './OscillatorCanvas';
import { ProjectileCanvas } from './ProjectileCanvas';
import {
  findLastSampleIndexAtOrBefore,
  projectOscillatorPhaseSamples,
  projectOscillatorTimeSamples,
  projectProjectileSamples,
} from './trajectoryBuffers';
import { createViewport, worldToCanvas } from './viewport';

interface SpyContext {
  clearRect: ReturnType<typeof vi.fn>;
  stroke: ReturnType<typeof vi.fn>;
  setTransform: ReturnType<typeof vi.fn>;
  lineTo: ReturnType<typeof vi.fn>;
  moveTo: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
}

function createPerCanvasContextMock() {
  const contexts = new WeakMap<HTMLCanvasElement, SpyContext>();
  const allCanvases = new Set<HTMLCanvasElement>();

  const getSpyFor = (canvas: HTMLCanvasElement): SpyContext => {
    const existing = contexts.get(canvas);
    if (existing) {
      return existing;
    }
    const spyCtx: SpyContext = {
      clearRect: vi.fn(),
      stroke: vi.fn(),
      setTransform: vi.fn(),
      lineTo: vi.fn(),
      moveTo: vi.fn(),
      drawImage: vi.fn(),
    };
    contexts.set(canvas, spyCtx);
    return spyCtx;
  };

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    allCanvases.add(this);
    const spyCtx = getSpyFor(this);
    const base: Record<string, unknown> = {
      clearRect: spyCtx.clearRect,
      stroke: spyCtx.stroke,
      setTransform: spyCtx.setTransform,
      lineTo: spyCtx.lineTo,
      moveTo: spyCtx.moveTo,
      drawImage: spyCtx.drawImage,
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

  const getOffscreenCanvases = (container: HTMLElement): HTMLCanvasElement[] => {
    const domCanvases = new Set(Array.from(container.querySelectorAll('canvas')));
    return Array.from(allCanvases).filter((c) => !domCanvases.has(c));
  };

  return { getSpyFor, getOffscreenCanvases };
}

function installResizeObserverMock() {
  let callback: ResizeObserverCallback | null = null;
  class MockResizeObserver implements ResizeObserver {
    constructor(cb: ResizeObserverCallback) {
      callback = cb;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const original = window.ResizeObserver;
  window.ResizeObserver = MockResizeObserver;

  return {
    trigger(width: number, height: number) {
      if (!callback) return;
      act(() => {
        callback!(
          [
            {
              contentRect: { width, height } as DOMRectReadOnly,
            } as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        );
      });
    },
    restore() {
      window.ResizeObserver = original;
    },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('trajectoryBuffers helpers', () => {
  it('finds the last sample index at or before target time via binary search', () => {
    const samples = [{ t: 0 }, { t: 0.25 }, { t: 0.5 }, { t: 0.75 }, { t: 1.0 }];
    expect(findLastSampleIndexAtOrBefore([], 0.5)).toBe(-1);
    expect(findLastSampleIndexAtOrBefore(samples, -0.1)).toBe(-1);
    expect(findLastSampleIndexAtOrBefore(samples, 0)).toBe(0);
    expect(findLastSampleIndexAtOrBefore(samples, 0.24)).toBe(0);
    expect(findLastSampleIndexAtOrBefore(samples, 0.25)).toBe(1);
    expect(findLastSampleIndexAtOrBefore(samples, 0.6)).toBe(2);
    expect(findLastSampleIndexAtOrBefore(samples, 1.0)).toBe(4);
    expect(findLastSampleIndexAtOrBefore(samples, 5.0)).toBe(4);
  });

  it('projects projectile and oscillator samples into flat Float32Arrays matching worldToCanvas', () => {
    const vp = createViewport(800, 400, { minX: -5, maxX: 50, minY: -10, maxY: 25 }, undefined, false);
    const projSim = simulateProjectile(
      { v0: 20, angleDeg: 45, y0: 2, gravity: 9.81, dragCoeff: 0 },
      { dt: 0.1, maxSteps: 50 },
    );
    const projBuf = projectProjectileSamples(projSim.samples, vp);
    expect(projBuf.length).toBe(projSim.samples.length * 2);
    for (let i = 0; i < projSim.samples.length; i++) {
      const expected = worldToCanvas(vp, projSim.samples[i].x, projSim.samples[i].y);
      expect(projBuf[i * 2]).toBeCloseTo(expected.px, 3);
      expect(projBuf[i * 2 + 1]).toBeCloseTo(expected.py, 3);
    }

    const oscSim = simulateOscillator(
      { mass: 1, stiffness: 10, damping: 0.2, x0: 1, v0: 0, duration: 2 },
      { dt: 0.1, maxSteps: 30 },
    );
    const timeBuf = projectOscillatorTimeSamples(oscSim.samples, vp);
    const phaseBuf = projectOscillatorPhaseSamples(oscSim.samples, vp);
    for (let i = 0; i < oscSim.samples.length; i++) {
      const expectedTime = worldToCanvas(vp, oscSim.samples[i].t, oscSim.samples[i].x);
      expect(timeBuf[i * 2]).toBeCloseTo(expectedTime.px, 3);
      expect(timeBuf[i * 2 + 1]).toBeCloseTo(expectedTime.py, 3);

      const expectedPhase = worldToCanvas(vp, oscSim.samples[i].x, oscSim.samples[i].v);
      expect(phaseBuf[i * 2]).toBeCloseTo(expectedPhase.px, 3);
      expect(phaseBuf[i * 2 + 1]).toBeCloseTo(expectedPhase.py, 3);
    }
  });
});

describe('ProjectileCanvas layered rendering', () => {
  it('skips static layer redraws, getComputedStyle, findPeakSample, and samples.reduce during currentTime updates on 20,000 samples', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');

    const params = { v0: 45, angleDeg: 45, y0: 5, gravity: 9.81, dragCoeff: 0.02 };
    const initial = simulateProjectile(params);
    const sim = simulateProjectile(params, {
      dt: initial.metrics.flightTime / 19_999,
      maxSteps: 20_000,
    });
    expect(sim.samples.length).toBeGreaterThanOrEqual(20_000);
    const idealSamples = sampleIdealTrajectory({ ...params, dragCoeff: 0 }, 120);
    const reduceSpy = vi.spyOn(sim.samples, 'reduce');

    const { container, rerender } = render(
      <ProjectileCanvas
        samples={sim.samples}
        idealSamples={idealSamples}
        metrics={sim.metrics}
        currentTime={0}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        showVelocityVectors
        showPeakMarker
        showIdealTrajectory
      />,
    );

    // Accessibility: single role="img" canvas, auxiliary static canvas is aria-hidden
    const canvases = container.querySelectorAll('canvas');
    expect(canvases.length).toBe(2);
    const [staticCanvas, dynamicCanvas] = Array.from(canvases);
    expect(staticCanvas).toHaveAttribute('aria-hidden', 'true');
    expect(staticCanvas).not.toHaveAttribute('role');
    expect(
      screen.getByRole('img', {
        name: 'Grafico interattivo della traiettoria del moto parabolico',
      }),
    ).toBe(dynamicCanvas);

    const staticSpy = getSpyFor(staticCanvas);
    const dynamicSpy = getSpyFor(dynamicCanvas);

    expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);

    const computedStyleBefore = getComputedStyleSpy.mock.calls.length;
    const peakCallsBefore = helperCounts.findPeakSample;
    const maxSpeedCallsBefore = helperCounts.computeMaxSpeed;
    const reduceCallsBefore = reduceSpy.mock.calls.length;

    // Advance currentTime across 20 playback ticks
    for (let i = 1; i <= 20; i++) {
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          idealSamples={idealSamples}
          metrics={sim.metrics}
          currentTime={(i / 20) * sim.metrics.flightTime}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          showVelocityVectors
          showPeakMarker
          showIdealTrajectory
        />,
      );
    }

    expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(21);
    expect(getComputedStyleSpy.mock.calls.length - computedStyleBefore).toBe(0);
    expect(helperCounts.findPeakSample - peakCallsBefore).toBe(0);
    expect(helperCounts.computeMaxSpeed - maxSpeedCallsBefore).toBe(0);
    expect(reduceSpy.mock.calls.length - reduceCallsBefore).toBe(0);
  });

  it('invalidates and redraws the static layer on theme, resize, parameter, and toggle changes while syncing DPR dimensions', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const resizeMock = installResizeObserverMock();
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      const params = { v0: 25, angleDeg: 45, y0: 2, gravity: 9.81, dragCoeff: 0.02 };
      const sim = simulateProjectile(params);
      const idealSamples = sampleIdealTrajectory({ ...params, dragCoeff: 0 }, 60);

      const { container, rerender } = render(
        <ProjectileCanvas
          samples={sim.samples}
          idealSamples={idealSamples}
          metrics={sim.metrics}
          currentTime={0.5}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          showVelocityVectors
          showPeakMarker
          showIdealTrajectory
        />,
      );

      const [staticCanvas, dynamicCanvas] = Array.from(container.querySelectorAll('canvas'));
      const staticSpy = getSpyFor(staticCanvas);
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);
      expect(staticCanvas.width).toBe(dynamicCanvas.width);
      expect(staticCanvas.height).toBe(dynamicCanvas.height);

      // Theme change invalidates static layer
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          idealSamples={idealSamples}
          metrics={sim.metrics}
          currentTime={0.5}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="chalkboard"
          showVelocityVectors
          showPeakMarker
          showIdealTrajectory
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(2);

      // Toggle showPeakMarker invalidates static layer
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          idealSamples={idealSamples}
          metrics={sim.metrics}
          currentTime={0.5}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="chalkboard"
          showVelocityVectors
          showPeakMarker={false}
          showIdealTrajectory
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(3);

      // Toggle showIdealTrajectory invalidates static layer
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          idealSamples={idealSamples}
          metrics={sim.metrics}
          currentTime={0.5}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="chalkboard"
          showVelocityVectors
          showPeakMarker={false}
          showIdealTrajectory={false}
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(4);

      // Resize invalidates static layer and keeps both canvases synced at DPR=2
      resizeMock.trigger(900, 500);
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(5);
      expect(staticCanvas.width).toBe(1800);
      expect(staticCanvas.height).toBe(1000);
      expect(dynamicCanvas.width).toBe(1800);
      expect(dynamicCanvas.height).toBe(1000);
    } finally {
      resizeMock.restore();
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });
});

describe('OscillatorCanvas layered rendering', () => {
  it('skips static layer redraws and getComputedStyle during currentTime updates in both time and phase modes on 20,000 samples', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');

    const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 20 };
    const sim = simulateOscillator(params, {
      dt: params.duration / 19_999,
      maxSteps: 20_000,
    });
    expect(sim.samples.length).toBeGreaterThanOrEqual(20_000);

    const { container, rerender } = render(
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
        showVelocityVector
        showEnvelope
      />,
    );

    const canvases = container.querySelectorAll('canvas');
    expect(canvases.length).toBe(2);
    const [staticCanvas, dynamicCanvas] = Array.from(canvases);
    expect(staticCanvas).toHaveAttribute('aria-hidden', 'true');
    expect(staticCanvas).not.toHaveAttribute('role');
    expect(
      screen.getByRole('img', {
        name: /Animazione massa-molla e grafico dello spostamento x\(t\)/i,
      }),
    ).toBe(dynamicCanvas);

    const staticSpy = getSpyFor(staticCanvas);
    const dynamicSpy = getSpyFor(dynamicCanvas);

    expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(1);

    // Time mode playback ticks
    const computedStyleBeforeTime = getComputedStyleSpy.mock.calls.length;
    for (let i = 1; i <= 15; i++) {
      const sample = sim.samples[Math.floor((i / 15) * (sim.samples.length - 1))];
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
          showVelocityVector
          showEnvelope
        />,
      );
    }
    expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(dynamicSpy.clearRect).toHaveBeenCalledTimes(16);
    expect(getComputedStyleSpy.mock.calls.length - computedStyleBeforeTime).toBe(0);

    // Switch to phase mode -> static layer redraws once
    rerender(
      <OscillatorCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={sim.samples[0].t}
        currentSample={sim.samples[0]}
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
      />,
    );
    expect(staticSpy.clearRect).toHaveBeenCalledTimes(2);

    // Phase mode playback ticks -> zero static redraws, zero getComputedStyle calls
    const computedStyleBeforePhase = getComputedStyleSpy.mock.calls.length;
    const dynamicBeforePhase = dynamicSpy.clearRect.mock.calls.length;
    for (let i = 1; i <= 15; i++) {
      const sample = sim.samples[Math.floor((i / 15) * (sim.samples.length - 1))];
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
          viewMode="phase"
          theme="paper"
          showVelocityVector
          showEnvelope
        />,
      );
    }
    expect(staticSpy.clearRect).toHaveBeenCalledTimes(2);
    expect(dynamicSpy.clearRect.mock.calls.length - dynamicBeforePhase).toBe(15);
    expect(getComputedStyleSpy.mock.calls.length - computedStyleBeforePhase).toBe(0);
  });

  it('invalidates the static layer on theme, showEnvelope, and resize changes while synchronizing DPR', () => {
    const { getSpyFor } = createPerCanvasContextMock();
    const resizeMock = installResizeObserverMock();
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 10 };
      const sim = simulateOscillator(params);

      const { container, rerender } = render(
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
          showVelocityVector
          showEnvelope
        />,
      );

      const [staticCanvas, dynamicCanvas] = Array.from(container.querySelectorAll('canvas'));
      const staticSpy = getSpyFor(staticCanvas);
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(1);

      // Toggle showEnvelope
      rerender(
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
          showVelocityVector
          showEnvelope={false}
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(2);

      // Switch theme
      rerender(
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
          theme="chalkboard"
          showVelocityVector
          showEnvelope={false}
        />,
      );
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(3);

      // Resize synchronizes both layers at DPR=2
      resizeMock.trigger(820, 460);
      expect(staticSpy.clearRect).toHaveBeenCalledTimes(4);
      expect(staticCanvas.width).toBe(1640);
      expect(staticCanvas.height).toBe(920);
      expect(dynamicCanvas.width).toBe(1640);
      expect(dynamicCanvas.height).toBe(920);
    } finally {
      resizeMock.restore();
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });
});

describe('Progressive offscreen trail buffer regression tests', () => {
  it('bounds cumulative ProjectileCanvas trail lineTo calls to O(N) over 20 forward frames on 20,000 samples and skips stroking when lastIdx is unchanged', () => {
    const { getSpyFor, getOffscreenCanvases } = createPerCanvasContextMock();

    const params = { v0: 45, angleDeg: 45, y0: 5, gravity: 9.81, dragCoeff: 0.02 };
    const initial = simulateProjectile(params);
    const sim = simulateProjectile(params, {
      dt: initial.metrics.flightTime / 19_999,
      maxSteps: 20_000,
    });
    expect(sim.samples.length).toBeGreaterThanOrEqual(20_000);

    const { container, rerender, unmount } = render(
      <ProjectileCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={0}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        showVelocityVectors={false}
        showPeakMarker={false}
        showIdealTrajectory={false}
      />,
    );

    // Two-DOM-canvas invariant preserved
    const domCanvases = container.querySelectorAll('canvas');
    expect(domCanvases.length).toBe(2);
    const dynamicCanvas = domCanvases[1];
    const dynamicSpy = getSpyFor(dynamicCanvas);

    const offscreenCanvases = getOffscreenCanvases(container);
    expect(offscreenCanvases.length).toBe(1);
    const offscreenCanvas = offscreenCanvases[0];
    const offscreenSpy = getSpyFor(offscreenCanvas);

    expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(1);

    // 20 forward playback ticks spanning the full 20,000-sample trajectory
    for (let i = 1; i <= 20; i++) {
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={(i / 20) * sim.metrics.flightTime}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          showVelocityVectors={false}
          showPeakMarker={false}
          showIdealTrajectory={false}
        />,
      );
    }

    // Offscreen buffer should not have been cleared after initial setup
    expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(1);
    // Cumulative trail lineTo calls across offscreen + foreground transient tips are O(N)
    const totalLineToCalls =
      offscreenSpy.lineTo.mock.calls.length + dynamicSpy.lineTo.mock.calls.length;
    expect(totalLineToCalls).toBeGreaterThanOrEqual(sim.samples.length - 1);
    expect(totalLineToCalls).toBeLessThanOrEqual(sim.samples.length + 40);
    // Each frame blitted the retained offscreen canvas onto foreground
    expect(dynamicSpy.drawImage).toHaveBeenCalledTimes(21);

    // Repeated frames at the same lastIdx should emit zero additional offscreen lineTo/stroke calls
    const midIdx = 5000;
    const tA = sim.samples[midIdx].t;
    const tB = sim.samples[midIdx].t + (sim.samples[midIdx + 1].t - sim.samples[midIdx].t) * 0.25;
    const tC = sim.samples[midIdx].t + (sim.samples[midIdx + 1].t - sim.samples[midIdx].t) * 0.75;

    // Scrub backward to midIdx -> triggers rebuild once
    rerender(
      <ProjectileCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={tA}
        y0={params.y0}
        dragCoeff={params.dragCoeff}
        theme="paper"
        showVelocityVectors={false}
        showPeakMarker={false}
        showIdealTrajectory={false}
      />,
    );
    expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(2);

    const lineToBeforeHold = offscreenSpy.lineTo.mock.calls.length;
    const strokeBeforeHold = offscreenSpy.stroke.mock.calls.length;
    const drawImageBeforeHold = dynamicSpy.drawImage.mock.calls.length;

    for (const t of [tB, tC]) {
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={t}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          showVelocityVectors={false}
          showPeakMarker={false}
          showIdealTrajectory={false}
        />,
      );
    }

    expect(offscreenSpy.lineTo.mock.calls.length - lineToBeforeHold).toBe(0);
    expect(offscreenSpy.stroke.mock.calls.length - strokeBeforeHold).toBe(0);
    expect(dynamicSpy.drawImage.mock.calls.length - drawImageBeforeHold).toBe(2);

    // Unmount releases offscreen backing store memory
    unmount();
    expect(offscreenCanvas.width).toBe(0);
    expect(offscreenCanvas.height).toBe(0);
  });

  it('bounds cumulative OscillatorCanvas phase-mode trail lineTo calls to O(N) over 20 forward frames on 20,000 samples and skips stroking when lastIdx is unchanged', () => {
    const { getSpyFor, getOffscreenCanvases } = createPerCanvasContextMock();

    const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 20 };
    const sim = simulateOscillator(params, {
      dt: params.duration / 19_999,
      maxSteps: 20_000,
    });
    expect(sim.samples.length).toBeGreaterThanOrEqual(20_000);

    const { container, rerender, unmount } = render(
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
        viewMode="phase"
        theme="paper"
        showVelocityVector={false}
        showEnvelope={false}
      />,
    );

    const domCanvases = container.querySelectorAll('canvas');
    expect(domCanvases.length).toBe(2);
    const dynamicCanvas = domCanvases[1];
    const dynamicSpy = getSpyFor(dynamicCanvas);

    const offscreenCanvases = getOffscreenCanvases(container);
    expect(offscreenCanvases.length).toBe(1);
    const offscreenCanvas = offscreenCanvases[0];
    const offscreenSpy = getSpyFor(offscreenCanvas);

    expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(1);

    for (let i = 1; i <= 20; i++) {
      rerender(
        <OscillatorCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={(i / 20) * params.duration}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="paper"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
    }

    expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(1);
    expect(offscreenSpy.lineTo.mock.calls.length).toBeGreaterThanOrEqual(sim.samples.length - 1);
    expect(offscreenSpy.lineTo.mock.calls.length).toBeLessThanOrEqual(sim.samples.length + 40);
    expect(dynamicSpy.drawImage).toHaveBeenCalledTimes(21);

    // Scrub backward to midIdx -> rebuilds offscreen trail
    const midIdx = 4000;
    const tA = sim.samples[midIdx].t;
    const tB = sim.samples[midIdx].t + (sim.samples[midIdx + 1].t - sim.samples[midIdx].t) * 0.3;
    const tC = sim.samples[midIdx].t + (sim.samples[midIdx + 1].t - sim.samples[midIdx].t) * 0.7;

    rerender(
      <OscillatorCanvas
        samples={sim.samples}
        metrics={sim.metrics}
        currentTime={tA}
        duration={params.duration}
        mass={params.mass}
        stiffness={params.stiffness}
        damping={params.damping}
        x0={params.x0}
        v0={params.v0}
        viewMode="phase"
        theme="paper"
        showVelocityVector={false}
        showEnvelope={false}
      />,
    );
    expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(2);

    const lineToBeforeHold = offscreenSpy.lineTo.mock.calls.length;
    const strokeBeforeHold = offscreenSpy.stroke.mock.calls.length;
    const drawImageBeforeHold = dynamicSpy.drawImage.mock.calls.length;

    for (const t of [tB, tC]) {
      rerender(
        <OscillatorCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={t}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="paper"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
    }

    expect(offscreenSpy.lineTo.mock.calls.length - lineToBeforeHold).toBe(0);
    expect(offscreenSpy.stroke.mock.calls.length - strokeBeforeHold).toBe(0);
    expect(dynamicSpy.drawImage.mock.calls.length - drawImageBeforeHold).toBe(2);

    // Unmount releases offscreen backing store memory
    unmount();
    expect(offscreenCanvas.width).toBe(0);
    expect(offscreenCanvas.height).toBe(0);
  });

  it('clears and rebuilds the offscreen trail with synchronized DPR dimensions on reset, theme, samples, viewMode, and resize changes', () => {
    const { getSpyFor, getOffscreenCanvases } = createPerCanvasContextMock();
    const resizeMock = installResizeObserverMock();
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 10 };
      const simA = simulateOscillator(params, { dt: 0.05, maxSteps: 300 });
      const simB = simulateOscillator({ ...params, stiffness: 25 }, { dt: 0.05, maxSteps: 300 });

      const { container, rerender } = render(
        <OscillatorCanvas
          samples={simA.samples}
          metrics={simA.metrics}
          currentTime={simA.samples[50].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="paper"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );

      const offscreenCanvas = getOffscreenCanvases(container)[0];
      const offscreenSpy = getSpyFor(offscreenCanvas);
      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(1);
      expect(offscreenSpy.lineTo).toHaveBeenCalledTimes(50);

      // Reset to t = 0 -> clears offscreen buffer
      rerender(
        <OscillatorCanvas
          samples={simA.samples}
          metrics={simA.metrics}
          currentTime={0}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="paper"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(2);

      // Advance forward to index 40 -> incremental delta (no clearRect)
      rerender(
        <OscillatorCanvas
          samples={simA.samples}
          metrics={simA.metrics}
          currentTime={simA.samples[40].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="paper"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(2);

      // Theme change -> invalidates and rebuilds 0..40
      const lineToBeforeTheme = offscreenSpy.lineTo.mock.calls.length;
      rerender(
        <OscillatorCanvas
          samples={simA.samples}
          metrics={simA.metrics}
          currentTime={simA.samples[40].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="chalkboard"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(3);
      expect(offscreenSpy.lineTo.mock.calls.length - lineToBeforeTheme).toBe(40);

      // Samples change -> invalidates and rebuilds 0..40
      const lineToBeforeSamples = offscreenSpy.lineTo.mock.calls.length;
      rerender(
        <OscillatorCanvas
          samples={simB.samples}
          metrics={simB.metrics}
          currentTime={simB.samples[40].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={25}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="chalkboard"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(4);
      expect(offscreenSpy.lineTo.mock.calls.length - lineToBeforeSamples).toBe(40);

      // Switch viewMode to time and back to phase -> rebuilds offscreen buffer
      rerender(
        <OscillatorCanvas
          samples={simB.samples}
          metrics={simB.metrics}
          currentTime={simB.samples[40].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={25}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="time"
          theme="chalkboard"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
      rerender(
        <OscillatorCanvas
          samples={simB.samples}
          metrics={simB.metrics}
          currentTime={simB.samples[40].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={25}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="chalkboard"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );
      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(5);

      // Container resize -> clears, redraws, and synchronizes DPR=2 dimensions (plotHeight = 480 - 185 = 295)
      resizeMock.trigger(880, 480);
      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(6);
      expect(offscreenCanvas.width).toBe(1760);
      expect(offscreenCanvas.height).toBe(590);
    } finally {
      resizeMock.restore();
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });

  it('falls back gracefully to direct foreground stroking when offscreen 2D context is null', () => {
    const domLineTo = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      // Return null for detached offscreen canvases (not connected to document)
      if (!this.isConnected) {
        return null;
      }
      const base: Record<string, unknown> = {
        lineTo: domLineTo,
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

    const params = { v0: 25, angleDeg: 45, y0: 2, gravity: 9.81, dragCoeff: 0.02 };
    const sim = simulateProjectile(params, { dt: 0.05, maxSteps: 100 });

    expect(() =>
      render(
        <ProjectileCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={sim.samples[20].t}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          showVelocityVectors={false}
          showPeakMarker={false}
          showIdealTrajectory={false}
        />,
      ),
    ).not.toThrow();

    // Fallback stroked the trail directly onto the connected foreground canvas
    expect(domLineTo.mock.calls.length).toBeGreaterThanOrEqual(20);
  });

  it('sizes OscillatorCanvas phase-mode offscreen buffer to plotHeight with zero offscreen vertical transform and blits at stageHeight offset', () => {
    const { getSpyFor, getOffscreenCanvases } = createPerCanvasContextMock();
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      const params = { mass: 1, stiffness: 16, damping: 0.4, x0: 1.5, v0: 0, duration: 10 };
      const sim = simulateOscillator(params, { dt: 0.05, maxSteps: 300 });

      const { container, rerender } = render(
        <OscillatorCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={sim.samples[20].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="paper"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );

      const dynamicCanvas = container.querySelectorAll('canvas')[1];
      const dynamicSpy = getSpyFor(dynamicCanvas);
      const offscreenCanvas = getOffscreenCanvases(container)[0];
      const offscreenSpy = getSpyFor(offscreenCanvas);

      // Default 760x420 layout: stageHeight = 168, plotHeight = 252 -> DPR=2 offscreen is 1520x504 (40% smaller than 1520x840)
      expect(offscreenCanvas.width).toBe(1520);
      expect(offscreenCanvas.height).toBe(504);
      expect(offscreenCanvas.width * offscreenCanvas.height).toBe(1520 * 504);
      expect(offscreenCanvas.width * offscreenCanvas.height).toBeLessThan(1520 * 840);

      // Offscreen strokes use plot-local coordinates (zero vertical transform offset)
      expect(offscreenSpy.setTransform.mock.calls.length).toBeGreaterThanOrEqual(2);
      for (const call of offscreenSpy.setTransform.mock.calls) {
        expect(call).toEqual([2, 0, 0, 2, 0, 0]);
      }

      // Foreground composites offscreen buffer at vertical offset stageHeight with plotHeight
      expect(dynamicSpy.drawImage).toHaveBeenLastCalledWith(offscreenCanvas, 0, 168, 760, 252);

      // Incremental forward step preserves zero offscreen vertical transform and offset blit without clearing
      rerender(
        <OscillatorCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={sim.samples[40].t}
          duration={params.duration}
          mass={params.mass}
          stiffness={params.stiffness}
          damping={params.damping}
          x0={params.x0}
          v0={params.v0}
          viewMode="phase"
          theme="paper"
          showVelocityVector={false}
          showEnvelope={false}
        />,
      );

      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(1);
      for (const call of offscreenSpy.setTransform.mock.calls) {
        expect(call).toEqual([2, 0, 0, 2, 0, 0]);
      }
      expect(dynamicSpy.drawImage).toHaveBeenLastCalledWith(offscreenCanvas, 0, 168, 760, 252);
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });

  it('preserves ProjectileCanvas full-height offscreen sizing, zero vertical transform, and (0, 0) drawImage blit parity', () => {
    const { getSpyFor, getOffscreenCanvases } = createPerCanvasContextMock();
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      const params = { v0: 25, angleDeg: 45, y0: 2, gravity: 9.81, dragCoeff: 0.02 };
      const sim = simulateProjectile(params, { dt: 0.05, maxSteps: 100 });

      const { container, rerender } = render(
        <ProjectileCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={sim.samples[20].t}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          showVelocityVectors={false}
          showPeakMarker={false}
          showIdealTrajectory={false}
        />,
      );

      const dynamicCanvas = container.querySelectorAll('canvas')[1];
      const dynamicSpy = getSpyFor(dynamicCanvas);
      const offscreenCanvas = getOffscreenCanvases(container)[0];
      const offscreenSpy = getSpyFor(offscreenCanvas);

      // Default 720x400 ProjectileCanvas at DPR=2 with topOffset=0
      expect(offscreenCanvas.width).toBe(1440);
      expect(offscreenCanvas.height).toBe(800);
      for (const call of offscreenSpy.setTransform.mock.calls) {
        expect(call).toEqual([2, 0, 0, 2, 0, 0]);
      }
      expect(dynamicSpy.drawImage).toHaveBeenLastCalledWith(offscreenCanvas, 0, 0, 720, 400);

      // Incremental forward step preserves full-canvas parity
      rerender(
        <ProjectileCanvas
          samples={sim.samples}
          metrics={sim.metrics}
          currentTime={sim.samples[40].t}
          y0={params.y0}
          dragCoeff={params.dragCoeff}
          theme="paper"
          showVelocityVectors={false}
          showPeakMarker={false}
          showIdealTrajectory={false}
        />,
      );

      expect(offscreenSpy.clearRect).toHaveBeenCalledTimes(1);
      for (const call of offscreenSpy.setTransform.mock.calls) {
        expect(call).toEqual([2, 0, 0, 2, 0, 0]);
      }
      expect(dynamicSpy.drawImage).toHaveBeenLastCalledWith(offscreenCanvas, 0, 0, 720, 400);
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });
});
