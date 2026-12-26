import { render, screen } from '@testing-library/react';
import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { MathFormula } from './MathFormula';

const PARABOLIC_LATEX = 'y(x) = x \\tan(\\theta) - \\frac{g x^2}{2 v_0^2 \\cos^2(\\theta)}';

describe('MathFormula & KaTeX', () => {
  it('renders parabolic trajectory LaTeX via katex.renderToString without errors', () => {
    const html = katex.renderToString(PARABOLIC_LATEX, {
      displayMode: true,
      throwOnError: true,
    });
    expect(html).toContain('katex');
    expect(html).toContain('tan');
  });

  it('renders display and inline formulas inside MathFormula component', () => {
    const { container: displayContainer } = render(
      <MathFormula display formula={PARABOLIC_LATEX} />,
    );
    expect(displayContainer.querySelector('.katex-display')).not.toBeNull();

    const { container: inlineContainer } = render(<MathFormula formula="v_0" />);
    expect(inlineContainer.querySelector('.katex')).not.toBeNull();
    expect(inlineContainer.querySelector('.katex-display')).toBeNull();
  });

  it('renders a graceful fallback instead of crashing on invalid LaTeX', () => {
    render(<MathFormula formula="\\frac{1}{" />);
    const fallback = screen.getByRole('status');
    expect(fallback).toBeInTheDocument();
    expect(fallback).toHaveTextContent('errore LaTeX');
  });
});
