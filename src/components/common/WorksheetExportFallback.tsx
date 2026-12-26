import { useEffect } from 'react';

export interface WorksheetExportFallbackProps {
  onClose?: () => void;
}

export function WorksheetExportFallback({ onClose }: WorksheetExportFallbackProps) {
  useEffect(() => {
    if (!onClose) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="status"
      aria-live="polite"
      onClick={(event) => {
        if (onClose && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="nb-theme-transition flex items-center gap-3 rounded-xl border px-4 py-3 text-xs font-medium"
        style={{
          backgroundColor: 'var(--nb-surface)',
          borderColor: 'var(--nb-border)',
          color: 'var(--nb-text-muted)',
          boxShadow: 'var(--nb-shadow)',
        }}
      >
        <span
          className="h-2 w-2 animate-pulse rounded-full"
          style={{ backgroundColor: 'var(--nb-accent)' }}
          aria-hidden="true"
        />
        <span>Caricamento esportazione…</span>
      </div>
    </div>
  );
}
