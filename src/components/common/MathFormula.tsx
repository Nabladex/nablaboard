import { useMemo } from 'react';
import katex from 'katex';

export interface MathFormulaProps {
  formula: string;
  display?: boolean;
  className?: string;
}

interface RenderResult {
  html: string;
  error: string | null;
}

export function MathFormula({ formula, display = false, className = '' }: MathFormulaProps) {
  const result = useMemo<RenderResult>(() => {
    try {
      const html = katex.renderToString(formula, {
        displayMode: display,
        throwOnError: true,
        strict: false,
      });
      return { html, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Errore di rendering LaTeX';
      return { html: '', error: message };
    }
  }, [formula, display]);

  if (result.error) {
    const FallbackTag = display ? 'div' : 'span';
    return (
      <FallbackTag
        role="status"
        aria-label={`Formula non valida: ${formula}`}
        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs ${className}`}
        style={{
          borderColor: 'var(--nb-accent-secondary)',
          backgroundColor: 'var(--nb-accent-secondary-soft)',
          color: 'var(--nb-text)',
        }}
        title={result.error}
      >
        <span>{formula}</span>
        <span style={{ color: 'var(--nb-accent-secondary)' }}>(errore LaTeX)</span>
      </FallbackTag>
    );
  }

  if (display) {
    return (
      <div
        className={`nb-math-display ${className}`}
        dangerouslySetInnerHTML={{ __html: result.html }}
      />
    );
  }

  return (
    <span
      className={`nb-math-inline ${className}`}
      dangerouslySetInnerHTML={{ __html: result.html }}
    />
  );
}
