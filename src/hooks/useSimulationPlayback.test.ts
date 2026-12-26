import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSimulationPlayback } from './useSimulationPlayback';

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

describe('useSimulationPlayback', () => {
  it('advances currentTime via requestAnimationFrame and keeps togglePlay referentially stable', () => {
    const raf = createRafHarness();
    const { result } = renderHook(
      ({ duration, resetKey }) => useSimulationPlayback({ duration, resetKey }),
      { initialProps: { duration: 2, resetKey: 0 } },
    );

    const initialTogglePlay = result.current.togglePlay;
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.currentTime).toBe(0);

    act(() => {
      result.current.togglePlay();
    });
    expect(result.current.isPlaying).toBe(true);

    // First rAF initializes lastFrameRef, subsequent ticks advance time
    raf.step(16);
    for (let i = 0; i < 10; i++) {
      raf.step(16);
      expect(result.current.togglePlay).toBe(initialTogglePlay);
    }

    expect(result.current.currentTime).toBeCloseTo(0.16, 4);
  });

  it('pauses at duration and restarts from zero when togglePlay is invoked again', () => {
    const raf = createRafHarness();
    const { result } = renderHook(
      ({ duration, resetKey }) => useSimulationPlayback({ duration, resetKey }),
      { initialProps: { duration: 0.5, resetKey: 0 } },
    );

    act(() => {
      result.current.setPlaybackRate(2);
      result.current.togglePlay();
    });

    raf.step(100); // anchor timestamp
    raf.step(300); // +0.3s * 2x = 0.6s >= 0.5s -> clamps and pauses

    expect(result.current.currentTime).toBe(0.5);
    expect(result.current.isPlaying).toBe(false);

    // Clicking play at duration restarts cleanly from 0
    act(() => {
      result.current.togglePlay();
    });
    expect(result.current.isPlaying).toBe(true);
    expect(result.current.currentTime).toBe(0);
  });

  it('pauses and resets currentTime to zero immediately when resetKey changes', () => {
    const raf = createRafHarness();
    const { result, rerender } = renderHook(
      ({ duration, resetKey }) => useSimulationPlayback({ duration, resetKey }),
      { initialProps: { duration: 4, resetKey: 0 } },
    );

    act(() => {
      result.current.togglePlay();
    });
    raf.step(16);
    raf.step(100);
    expect(result.current.isPlaying).toBe(true);
    expect(result.current.currentTime).toBeGreaterThan(0);

    rerender({ duration: 4, resetKey: 1 });
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.currentTime).toBe(0);
  });

  it('supports seek, reset, and clamps currentTime when duration decreases', () => {
    const { result, rerender } = renderHook(
      ({ duration, resetKey }) => useSimulationPlayback({ duration, resetKey }),
      { initialProps: { duration: 5, resetKey: 0 } },
    );

    act(() => {
      result.current.seek(3.5);
    });
    expect(result.current.currentTime).toBe(3.5);
    expect(result.current.isPlaying).toBe(false);

    rerender({ duration: 2, resetKey: 0 });
    expect(result.current.currentTime).toBe(2);

    act(() => {
      result.current.reset();
    });
    expect(result.current.currentTime).toBe(0);
  });
});
