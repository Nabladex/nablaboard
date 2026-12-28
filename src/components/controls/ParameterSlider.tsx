import { memo, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent } from 'react';
import type { ParameterDefinition } from '../../engine/types';
import { MathFormula } from '../common/MathFormula';

const MemoMathFormula = memo(MathFormula);

export interface ParameterSliderProps {
  definition: ParameterDefinition;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
}

function clampValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getDecimalPlaces(step: number): number {
  if (!Number.isFinite(step) || step <= 0) {
    return 0;
  }
  const str = String(step);
  if (str.includes('e-')) {
    const exp = Number(str.split('e-')[1]);
    return Number.isFinite(exp) ? exp : 0;
  }
  const dotIndex = str.indexOf('.');
  return dotIndex === -1 ? 0 : str.length - dotIndex - 1;
}

function formatValue(value: number, step: number): string {
  const decimals = getDecimalPlaces(step);
  if (decimals === 0) {
    return String(Math.round(value));
  }
  return value.toFixed(decimals);
}

function ParameterSliderInner({
  definition,
  value,
  onChange,
  disabled = false,
  className = '',
}: ParameterSliderProps) {
  const { id, label, symbolLatex, unit, min, max, step } = definition;
  const clampedValue = clampValue(value, min, max);
  const formattedValue = formatValue(clampedValue, step);
  const [draftText, setDraftText] = useState<string>(formattedValue);
  const [isEditing, setIsEditing] = useState(false);
  const skipNextBlurCommitRef = useRef(false);

  const displayedInputText = isEditing ? draftText : formattedValue;

  const inputId = `param-slider-${id}`;
  const numberId = `param-number-${id}`;

  const rangeSpan = max - min;
  const percent = rangeSpan > 0 ? ((clampedValue - min) / rangeSpan) * 100 : 0;

  const handleRangeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const parsed = Number(event.target.value);
    if (Number.isFinite(parsed)) {
      const next = clampValue(parsed, min, max);
      onChange(next);
    }
  };

  const commitNumberInput = (raw: string) => {
    const parsed = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(parsed)) {
      return;
    }
    const next = clampValue(parsed, min, max);
    if (next !== value) {
      onChange(next);
    }
  };

  const handleNumberChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    if (isEditing) {
      setDraftText(raw);
    }
    const parsed = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(parsed)) {
      onChange(clampValue(parsed, min, max));
    }
  };

  const handleNumberFocus = () => {
    skipNextBlurCommitRef.current = false;
    setDraftText(formattedValue);
    setIsEditing(true);
  };

  const handleNumberBlur = (event: FocusEvent<HTMLInputElement>) => {
    setIsEditing(false);
    if (skipNextBlurCommitRef.current) {
      skipNextBlurCommitRef.current = false;
      return;
    }
    commitNumberInput(event.target.value);
  };

  const handleNumberKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      skipNextBlurCommitRef.current = true;
      setIsEditing(false);
      setDraftText(formattedValue);
      event.currentTarget.blur();
    }
  };

  return (
    <div
      className={`nb-theme-transition rounded-lg border p-3 ${disabled ? 'opacity-60' : ''} ${className}`}
      style={{
        borderColor: 'var(--nb-border)',
        backgroundColor: 'var(--nb-surface-muted)',
      }}
    >
      <div className="mb-2 flex items-start justify-between gap-2 text-xs">
        <label
          htmlFor={inputId}
          className="flex min-w-0 items-center gap-1.5 font-medium"
        >
          <span className="shrink-0" style={{ color: 'var(--nb-text)' }}>
            <MemoMathFormula formula={symbolLatex} />
          </span>
          <span className="leading-tight" style={{ color: 'var(--nb-text-muted)' }}>
            {label}
          </span>
        </label>

        <div className="flex shrink-0 items-center gap-1">
          <input
            id={numberId}
            type="number"
            min={min}
            max={max}
            step={step}
            value={displayedInputText}
            disabled={disabled}
            onChange={handleNumberChange}
            onFocus={handleNumberFocus}
            onBlur={handleNumberBlur}
            onKeyDown={handleNumberKeyDown}
            aria-label={`${label} (valore numerico)`}
            className="nb-theme-transition w-16 rounded border px-1.5 py-0.5 text-right font-mono text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--nb-surface)',
              borderColor: 'var(--nb-control-border)',
              color: 'var(--nb-accent)',
            }}
          />
          {unit ? (
            <span
              className="min-w-7 font-mono text-[10px]"
              style={{ color: 'var(--nb-text-muted)' }}
            >
              {unit}
            </span>
          ) : null}
        </div>
      </div>

      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={clampedValue}
        disabled={disabled}
        onChange={handleRangeChange}
        aria-label={label}
        aria-valuetext={`${formattedValue} ${unit}`.trim()}
        className="nb-slider w-full cursor-pointer disabled:cursor-not-allowed"
        style={{
          accentColor: 'var(--nb-accent)',
          background: `linear-gradient(to right, var(--nb-accent) 0%, var(--nb-accent) ${percent}%, var(--nb-track-bg) ${percent}%, var(--nb-track-bg) 100%)`,
        }}
      />

      <div
        className="mt-1 flex items-center justify-between font-mono text-[10px]"
        style={{ color: 'var(--nb-text-muted)' }}
        aria-hidden="true"
      >
        <span>
          {min} {unit}
        </span>
        <span>
          {max} {unit}
        </span>
      </div>
    </div>
  );
}

export const MemoizedParameterSlider = memo(ParameterSliderInner);
MemoizedParameterSlider.displayName = 'ParameterSlider';

export function ParameterSlider(props: ParameterSliderProps) {
  return <MemoizedParameterSlider {...props} />;
}
