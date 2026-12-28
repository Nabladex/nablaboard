import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { getLoadedKatex, loadKatex, type KatexModule } from '../../utils/katexLoader';

export interface MathFormulaProps {
  formula: string;
  display?: boolean;
  className?: string;
  /** Optional minimum interval in ms between KaTeX renders while throttled. */
  throttleMs?: number;
  /** When true (and throttleMs > 0), throttles KaTeX renders with a trailing flush on release/idle. */
  isThrottled?: boolean;
}

interface RenderResult {
  html: string;
  error: string | null;
}

function MathFormulaInner({
  formula,
  display = false,
  className = '',
  throttleMs = 0,
  isThrottled = false,
}: MathFormulaProps) {
  const [katexModule, setKatexModule] = useState<KatexModule | null>(() => getLoadedKatex());
  const [, setFlushTick] = useState(0);

  const renderedFormulaRef = useRef(formula);
  const lastRenderTimeRef = useRef<number>(-Infinity);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (katexModule) {
      return;
    }

    let cancelled = false;
    void loadKatex()
      .then((loaded) => {
        if (!cancelled) {
          setKatexModule(loaded);
        }
      })
      .catch(() => {
        // Keep compact fallback if dynamic import fails
      });

    return () => {
      cancelled = true;
    };
  }, [katexModule]);

  const shouldThrottle = throttleMs > 0 && isThrottled;
  let effectiveFormula = formula;

  if (shouldThrottle) {
    const now = Date.now();
    if (
      formula === renderedFormulaRef.current ||
      now - lastRenderTimeRef.current >= throttleMs
    ) {
      if (formula !== renderedFormulaRef.current) {
        lastRenderTimeRef.current = now;
      }
      renderedFormulaRef.current = formula;
      effectiveFormula = formula;
    } else {
      effectiveFormula = renderedFormulaRef.current;
    }
  } else {
    renderedFormulaRef.current = formula;
    if (throttleMs > 0) {
      lastRenderTimeRef.current = Date.now();
    }
  }

  useEffect(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!shouldThrottle || formula === renderedFormulaRef.current) {
      return;
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setFlushTick((tick) => tick + 1);
    }, throttleMs);
  }, [formula, shouldThrottle, throttleMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const result = useMemo<RenderResult | null>(() => {
    if (!katexModule) {
      return null;
    }

    try {
      const html = katexModule.renderToString(effectiveFormula, {
        displayMode: display,
        throwOnError: true,
        strict: false,
      });
      return { html, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Errore di rendering LaTeX';
      return { html: '', error: message };
    }
  }, [katexModule, effectiveFormula, display]);

  if (!result) {
    if (display) {
      return (
        <div
          className={`nb-math-display font-serif italic ${className}`}
          aria-label={effectiveFormula}
        >
          {effectiveFormula}
        </div>
      );
    }

    return (
      <span
        className={`nb-math-inline font-serif italic ${className}`}
        aria-label={effectiveFormula}
      >
        {effectiveFormula}
      </span>
    );
  }

  if (result.error) {
    const FallbackTag = display ? 'div' : 'span';
    return (
      <FallbackTag
        role="status"
        aria-label={`Formula non valida: ${effectiveFormula}`}
        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs ${className}`}
        style={{
          borderColor: 'var(--nb-accent-secondary)',
          backgroundColor: 'var(--nb-accent-secondary-soft)',
          color: 'var(--nb-text)',
        }}
        title={result.error}
      >
        <span>{effectiveFormula}</span>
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

export const MemoizedMathFormula = memo(MathFormulaInner);
MemoizedMathFormula.displayName = 'MathFormula';

export function MathFormula(props: MathFormulaProps) {
  return <MemoizedMathFormula {...props} />;
}
