import type { ComponentType } from 'react';

export type VisualToggleVariant = 'row' | 'pill';

export interface VisualToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  variant?: VisualToggleVariant;
}

export function VisualToggle({
  checked,
  onChange,
  label,
  icon: Icon,
  variant = 'row',
}: VisualToggleProps) {
  const isPill = variant === 'pill';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={
        isPill
          ? 'nb-theme-transition inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1 text-left text-xs font-medium hover:opacity-90'
          : 'nb-theme-transition flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium'
      }
      style={{
        backgroundColor: checked
          ? 'var(--nb-accent-soft)'
          : isPill
            ? 'var(--nb-surface)'
            : 'var(--nb-surface-muted)',
        borderColor: checked ? 'var(--nb-accent)' : 'var(--nb-control-border)',
        color: checked ? 'var(--nb-accent)' : 'var(--nb-text-muted)',
      }}
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
      <span
        className="inline-flex h-4 w-7 shrink-0 items-center rounded-full p-[1px] transition-colors"
        style={{
          backgroundColor: checked ? 'var(--nb-accent)' : 'var(--nb-track-bg)',
          justifyContent: checked ? 'flex-end' : 'flex-start',
          border: '1px solid transparent',
        }}
        aria-hidden="true"
      >
        <span
          className="h-3 w-3 rounded-full"
          style={{
            backgroundColor: 'var(--nb-surface)',
            border: '1px solid transparent',
          }}
        />
      </span>
    </button>
  );
}
