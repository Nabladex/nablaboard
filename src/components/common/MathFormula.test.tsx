import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import katex from 'katex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as katexLoader from '../../utils/katexLoader';
import { PROJECTILE_STATIC_FORMULAS } from '../../utils/staticMathManifest';
import { ProjectileSimulation } from '../../simulations/projectile/ProjectileSimulation';
import { MathFormula, MemoizedMathFormula } from './MathFormula';

const PARABOLIC_LATEX = 'y(x) = x \\tan(\\theta) - \\frac{g x^2}{2 v_0^2 \\cos^2(\\theta)}';
const DYNAMIC_INLINE_LATEX = "f'(x) = 2x";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('MathFormula & KaTeX', () => {
  it('renders parabolic trajectory LaTeX via katex.renderToString without errors', () => {
    const html = katex.renderToString(PARABOLIC_LATEX, {
      displayMode: true,
      throwOnError: true,
    });
    expect(html).toContain('katex');
    expect(html).toContain('tan');
  });

  it('deduplicates concurrent loadKatex() requests and caches the module for synchronous reads', async () => {
    const firstPromise = katexLoader.loadKatex();
    const secondPromise = katexLoader.loadKatex();

    expect(firstPromise).toBe(secondPromise);
    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    expect(first).toBe(second);
    expect(katexLoader.getLoadedKatex()).toBe(first);
  });

  it('renders a compact layout-stable fallback while loading and upgrades to KaTeX once resolved', async () => {
    const loadedKatex = await katexLoader.loadKatex();
    let resolveDeferred!: (mod: katexLoader.KatexModule) => void;
    const deferred = new Promise<katexLoader.KatexModule>((resolve) => {
      resolveDeferred = resolve;
    });

    vi.spyOn(katexLoader, 'getLoadedKatex').mockReturnValue(null);
    vi.spyOn(katexLoader, 'loadKatex').mockReturnValue(deferred);

    const { container: inlineContainer } = render(<MathFormula formula={DYNAMIC_INLINE_LATEX} />);
    const inlineFallback = inlineContainer.querySelector('span.nb-math-inline');
    expect(inlineFallback).not.toBeNull();
    expect(inlineFallback).toHaveTextContent(DYNAMIC_INLINE_LATEX);
    expect(inlineFallback).not.toHaveAttribute('role');
    expect(inlineFallback).not.toHaveAttribute('aria-label');
    expect(inlineFallback).not.toHaveAttribute('aria-labelledby');
    expect(inlineContainer.querySelector('.katex')).toBeNull();

    const { container: displayContainer } = render(
      <MathFormula display formula={PARABOLIC_LATEX} />,
    );
    const displayFallback = displayContainer.querySelector('div.nb-math-display');
    expect(displayFallback).not.toBeNull();
    expect(displayFallback).toHaveTextContent(PARABOLIC_LATEX);
    expect(displayFallback).not.toHaveAttribute('role');
    expect(displayFallback).not.toHaveAttribute('aria-label');
    expect(displayFallback).not.toHaveAttribute('aria-labelledby');
    expect(displayContainer.querySelector('.katex-display')).toBeNull();

    await act(async () => {
      resolveDeferred(loadedKatex);
      await deferred;
    });

    expect(inlineContainer.querySelector('.katex')).not.toBeNull();
    expect(displayContainer.querySelector('.katex-display')).not.toBeNull();
  });

  it('keeps rendering accessible fallback text without prohibited ARIA attributes when loadKatex() rejects', async () => {
    let rejectDeferred!: (reason?: unknown) => void;
    const deferred = new Promise<katexLoader.KatexModule>((_, reject) => {
      rejectDeferred = reject;
    });

    vi.spyOn(katexLoader, 'getLoadedKatex').mockReturnValue(null);
    vi.spyOn(katexLoader, 'loadKatex').mockReturnValue(deferred);

    const { container: inlineContainer } = render(<MathFormula formula={DYNAMIC_INLINE_LATEX} />);
    const { container: displayContainer } = render(
      <MathFormula display formula={PARABOLIC_LATEX} />,
    );

    await act(async () => {
      rejectDeferred(new Error('Network error loading KaTeX'));
      await deferred.catch(() => {});
    });

    const inlineFallback = inlineContainer.querySelector('span.nb-math-inline');
    expect(inlineFallback).not.toBeNull();
    expect(inlineFallback).toHaveTextContent(DYNAMIC_INLINE_LATEX);
    expect(inlineFallback).not.toHaveAttribute('role');
    expect(inlineFallback).not.toHaveAttribute('aria-label');
    expect(inlineFallback).not.toHaveAttribute('aria-labelledby');
    expect(inlineContainer.querySelector('.katex')).toBeNull();

    const displayFallback = displayContainer.querySelector('div.nb-math-display');
    expect(displayFallback).not.toBeNull();
    expect(displayFallback).toHaveTextContent(PARABOLIC_LATEX);
    expect(displayFallback).not.toHaveAttribute('role');
    expect(displayFallback).not.toHaveAttribute('aria-label');
    expect(displayFallback).not.toHaveAttribute('aria-labelledby');
    expect(displayContainer.querySelector('.katex-display')).toBeNull();
  });

  it('renders display and inline formulas inside MathFormula component', async () => {
    const { container: displayContainer } = render(
      <MathFormula display formula={PARABOLIC_LATEX} />,
    );
    await waitFor(() => {
      expect(displayContainer.querySelector('.katex-display')).not.toBeNull();
    });
    expect(displayContainer.querySelector('.nb-math-display')).not.toBeNull();

    // Once cached, subsequent MathFormula mounts render KaTeX synchronously
    const { container: inlineContainer } = render(<MathFormula formula={DYNAMIC_INLINE_LATEX} />);
    expect(inlineContainer.querySelector('.nb-math-inline')).not.toBeNull();
    expect(inlineContainer.querySelector('.katex')).not.toBeNull();
    expect(inlineContainer.querySelector('.katex-display')).toBeNull();
  });

  it('renders a graceful fallback instead of crashing on invalid LaTeX', async () => {
    render(<MathFormula formula="\\frac{1}{" />);
    const fallback = await screen.findByRole('status');
    expect(fallback).toBeInTheDocument();
    expect(fallback).toHaveTextContent('errore LaTeX');
  });

  it('skips re-rendering when wrapped in React.memo and props are unchanged', async () => {
    await katexLoader.loadKatex();
    const innerSpy = vi.spyOn(
      MemoizedMathFormula as unknown as { type: (...args: unknown[]) => unknown },
      'type',
    );

    const { rerender } = render(<MathFormula formula="f(x) = x^2" className="text-xs" />);
    expect(innerSpy).toHaveBeenCalledTimes(1);

    rerender(<MathFormula formula="f(x) = x^2" className="text-xs" />);
    expect(innerSpy).toHaveBeenCalledTimes(1);

    rerender(<MathFormula formula="f(x) = x^3" className="text-xs" />);
    expect(innerSpy).toHaveBeenCalledTimes(2);
  });

  it('throttles dynamic KaTeX renders during active drag and flushes immediately on release', async () => {
    vi.useFakeTimers();
    try {
      const loadedKatex = await katexLoader.loadKatex();
      const renderSpy = vi.spyOn(loadedKatex, 'renderToString');

      const { container, rerender } = render(
        <MathFormula formula="y = 0" throttleMs={100} isThrottled={false} />,
      );
      renderSpy.mockClear();

      // Simulate 54 rapid frames (~900 ms at 60Hz) while actively dragging
      for (let i = 1; i <= 54; i += 1) {
        act(() => {
          vi.advanceTimersByTime(16);
        });
        rerender(<MathFormula formula={`y = ${i}x`} throttleMs={100} isThrottled={true} />);
      }

      expect(renderSpy.mock.calls.length).toBeLessThanOrEqual(10);

      // Release drag: must flush the exact final formula immediately without waiting for timer
      rerender(<MathFormula formula="y = 54x" throttleMs={100} isThrottled={false} />);
      expect(renderSpy).toHaveBeenLastCalledWith('y = 54x', expect.any(Object));
      expect(container.textContent).toContain('54');
    } finally {
      vi.useRealTimers();
    }
  });

  it('flushes a pending throttled formula after the trailing interval when paused mid-drag', async () => {
    vi.useFakeTimers();
    try {
      const loadedKatex = await katexLoader.loadKatex();
      const renderSpy = vi.spyOn(loadedKatex, 'renderToString');

      const { rerender } = render(
        <MathFormula formula="y = 0" throttleMs={100} isThrottled={false} />,
      );
      renderSpy.mockClear();

      act(() => {
        vi.advanceTimersByTime(16);
      });
      rerender(<MathFormula formula="y = 7x" throttleMs={100} isThrottled={true} />);
      expect(renderSpy).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(renderSpy).toHaveBeenCalledTimes(1);
      expect(renderSpy).toHaveBeenLastCalledWith('y = 7x', expect.any(Object));
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders matched static landing formulas synchronously as MathML without calling loadKatex()', () => {
    const getLoadedSpy = vi.spyOn(katexLoader, 'getLoadedKatex').mockReturnValue(null);
    const loadSpy = vi.spyOn(katexLoader, 'loadKatex');

    for (const entry of PROJECTILE_STATIC_FORMULAS) {
      const { container, unmount } = render(
        <MathFormula formula={entry.formula} display={entry.display} />,
      );
      const wrapper = container.querySelector(
        entry.display ? 'div.nb-math-display' : 'span.nb-math-inline',
      );
      expect(wrapper).not.toBeNull();
      const mathEl = container.querySelector('math');
      expect(mathEl).not.toBeNull();
      const annotationEl = container.querySelector('annotation[encoding="application/x-tex"]');
      expect(annotationEl).not.toBeNull();
      expect(annotationEl?.textContent).toBe(entry.formula);
      unmount();
    }

    expect(getLoadedSpy).not.toHaveBeenCalled();
    expect(loadSpy).not.toHaveBeenCalled();
  });

  it('lazy-loads KaTeX when display mode does not match the static MathML map', () => {
    const deferred = new Promise<katexLoader.KatexModule>(() => {});
    vi.spyOn(katexLoader, 'getLoadedKatex').mockReturnValue(null);
    const loadSpy = vi.spyOn(katexLoader, 'loadKatex').mockReturnValue(deferred);

    const { container } = render(<MathFormula display formula="v_0" />);
    expect(container.querySelector('math')).toBeNull();
    expect(container.querySelector('div.nb-math-display')).toHaveTextContent('v_0');
    expect(loadSpy).toHaveBeenCalledTimes(1);
  });

  it('mounts ProjectileSimulation and renders all 11 landing formulas synchronously as MathML with zero loadKatex() calls', () => {
    const getLoadedSpy = vi.spyOn(katexLoader, 'getLoadedKatex').mockReturnValue(null);
    const loadSpy = vi.spyOn(katexLoader, 'loadKatex');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    const { container } = render(<ProjectileSimulation />);

    const mathNodes = container.querySelectorAll('math');
    expect(mathNodes.length).toBe(11);

    const annotations = Array.from(
      container.querySelectorAll('annotation[encoding="application/x-tex"]'),
    ).map((el) => el.textContent);
    expect(annotations.length).toBe(11);
    for (const entry of PROJECTILE_STATIC_FORMULAS) {
      expect(annotations).toContain(entry.formula);
    }

    expect(getLoadedSpy).not.toHaveBeenCalled();
    expect(loadSpy).not.toHaveBeenCalled();
  });
});
