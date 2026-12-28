import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import katex from 'katex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as katexLoader from '../../utils/katexLoader';
import { MathFormula } from './MathFormula';

const PARABOLIC_LATEX = 'y(x) = x \\tan(\\theta) - \\frac{g x^2}{2 v_0^2 \\cos^2(\\theta)}';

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

    const { container: inlineContainer } = render(<MathFormula formula="v_0" />);
    const inlineFallback = inlineContainer.querySelector('span.nb-math-inline');
    expect(inlineFallback).not.toBeNull();
    expect(inlineFallback).toHaveTextContent('v_0');
    expect(inlineContainer.querySelector('.katex')).toBeNull();

    const { container: displayContainer } = render(
      <MathFormula display formula={PARABOLIC_LATEX} />,
    );
    const displayFallback = displayContainer.querySelector('div.nb-math-display');
    expect(displayFallback).not.toBeNull();
    expect(displayContainer.querySelector('.katex-display')).toBeNull();

    await act(async () => {
      resolveDeferred(loadedKatex);
      await deferred;
    });

    expect(inlineContainer.querySelector('.katex')).not.toBeNull();
    expect(displayContainer.querySelector('.katex-display')).not.toBeNull();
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
    const { container: inlineContainer } = render(<MathFormula formula="v_0" />);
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
});
