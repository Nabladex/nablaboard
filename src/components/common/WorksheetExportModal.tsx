import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, FileText, Printer, X } from 'lucide-react';
import {
  downloadLatexFile,
  generateWorksheetLatex,
  getWorksheetFilename,
  type WorksheetDocument,
  type WorksheetMetadata,
} from '../../utils/worksheetExport';
import { MathFormula } from './MathFormula';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      !element.hasAttribute('hidden') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.tabIndex >= 0 &&
      !element.closest('[inert]'),
  );
}

/**
 * Traps Tab/Shift+Tab focus within a modal dialog, moves initial focus inside
 * when opened, handles Escape to close, and restores focus to the trigger
 * element on close.
 */
export function useModalFocusTrap(
  isActive: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  initialFocusRef: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isActive) {
      return;
    }

    const previouslyFocused =
      typeof globalThis.document !== 'undefined' &&
      globalThis.document.activeElement instanceof HTMLElement
        ? globalThis.document.activeElement
        : null;

    const initialTarget = initialFocusRef.current ?? dialogRef.current;
    if (initialTarget && typeof initialTarget.focus === 'function') {
      initialTarget.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const dialogEl = dialogRef.current;
      if (!dialogEl) {
        return;
      }

      const focusables = getFocusableElements(dialogEl);
      if (focusables.length === 0) {
        event.preventDefault();
        dialogEl.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active =
        globalThis.document.activeElement instanceof HTMLElement
          ? globalThis.document.activeElement
          : null;

      if (!active || !dialogEl.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey) {
        if (active === first || active === dialogEl) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (
        previouslyFocused &&
        previouslyFocused.isConnected &&
        typeof previouslyFocused.focus === 'function'
      ) {
        previouslyFocused.focus();
      }
    };
  }, [isActive, dialogRef, initialFocusRef]);
}

export interface WorksheetExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional static worksheet document (metadata overrides are merged automatically). */
  document?: WorksheetDocument;
  /** Optional builder callback invoked whenever title, className or includeSolutions changes. */
  buildDocument?: (overrides: Partial<WorksheetMetadata>) => WorksheetDocument;
}

export function WorksheetExportModal({
  isOpen,
  onClose,
  document: staticDocument,
  buildDocument,
}: WorksheetExportModalProps) {
  const [titleOverride, setTitleOverride] = useState('');
  const [classNameOverride, setClassNameOverride] = useState('');
  const [includeSolutions, setIncludeSolutions] = useState(true);
  const [copied, setCopied] = useState(false);

  const copyTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeDocument = useMemo<WorksheetDocument | null>(() => {
    if (!isOpen) {
      return null;
    }

    const overrides: Partial<WorksheetMetadata> = {
      includeSolutions,
      ...(titleOverride.trim().length > 0 ? { title: titleOverride.trim() } : {}),
      ...(classNameOverride.trim().length > 0
        ? { className: classNameOverride.trim() }
        : {}),
    };

    if (buildDocument) {
      return buildDocument(overrides);
    }

    if (staticDocument) {
      return {
        ...staticDocument,
        metadata: {
          ...staticDocument.metadata,
          ...overrides,
        },
      };
    }

    return null;
  }, [
    isOpen,
    buildDocument,
    staticDocument,
    titleOverride,
    classNameOverride,
    includeSolutions,
  ]);

  const latexSource = useMemo(() => {
    if (!activeDocument) {
      return '';
    }
    return generateWorksheetLatex(activeDocument);
  }, [activeDocument]);

  const isVisible = isOpen && activeDocument !== null;
  useModalFocusTrap(isVisible, dialogRef, closeButtonRef, onClose);

  if (!isVisible) {
    return null;
  }

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleDownloadLatex = () => {
    const filename = getWorksheetFilename(activeDocument);
    downloadLatexFile(filename, latexSource);
  };

  const handleCopyLatex = async () => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(latexSource);
      }
    } catch {
      // Ignore clipboard permission errors in restricted environments
    }

    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  const modalContent = (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="nb-print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px] outline-none md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="worksheet-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="nb-print-modal-shell nb-theme-transition flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: 'var(--nb-surface)',
          borderColor: 'var(--nb-border)',
          boxShadow: 'var(--nb-shadow)',
          color: 'var(--nb-text)',
        }}
      >
        {/* Modal Header */}
        <div
          className="nb-no-print flex items-center justify-between gap-3 border-b px-4 py-3 md:px-5"
          style={{ borderColor: 'var(--nb-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg"
              style={{
                backgroundColor: 'var(--nb-accent-soft)',
                color: 'var(--nb-accent)',
              }}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="worksheet-modal-title"
                className="text-sm font-bold tracking-tight md:text-base"
              >
                Esporta Scheda di Esercizi
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--nb-text-muted)' }}>
                Anteprima stampabile A4 (PDF) e sorgente LaTeX (.tex) compilabile
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra esportazione"
            className="nb-theme-transition inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border hover:opacity-80"
            style={{
              backgroundColor: 'var(--nb-surface-muted)',
              borderColor: 'var(--nb-border)',
              color: 'var(--nb-text)',
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Controls Bar */}
        <div
          className="nb-no-print grid grid-cols-1 gap-3 border-b px-4 py-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end md:px-5"
          style={{
            backgroundColor: 'var(--nb-surface-muted)',
            borderColor: 'var(--nb-border)',
          }}
        >
          <label
            htmlFor="worksheet-title-input"
            className="flex flex-col gap-1 text-xs font-medium"
          >
            <span style={{ color: 'var(--nb-text-muted)' }}>Titolo scheda</span>
            <input
              id="worksheet-title-input"
              name="worksheetTitle"
              type="text"
              value={titleOverride}
              onChange={(event) => setTitleOverride(event.target.value)}
              placeholder={
                buildDocument
                  ? buildDocument({ includeSolutions }).metadata.title
                  : (staticDocument?.metadata.title ?? 'Titolo scheda')
              }
              className="rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:ring-2"
              style={{
                backgroundColor: 'var(--nb-surface)',
                borderColor: 'var(--nb-border-strong)',
                color: 'var(--nb-text)',
              }}
            />
          </label>

          <label
            htmlFor="worksheet-class-input"
            className="flex flex-col gap-1 text-xs font-medium"
          >
            <span style={{ color: 'var(--nb-text-muted)' }}>Classe / Sezione</span>
            <input
              id="worksheet-class-input"
              name="worksheetClass"
              type="text"
              value={classNameOverride}
              onChange={(event) => setClassNameOverride(event.target.value)}
              placeholder="es. 4ª Liceo Scientifico"
              className="rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:ring-2"
              style={{
                backgroundColor: 'var(--nb-surface)',
                borderColor: 'var(--nb-border-strong)',
                color: 'var(--nb-text)',
              }}
            />
          </label>

          <button
            type="button"
            role="switch"
            aria-checked={includeSolutions}
            onClick={() => setIncludeSolutions((prev) => !prev)}
            className="nb-theme-transition inline-flex h-[34px] cursor-pointer items-center justify-between gap-2.5 rounded-lg border px-3 text-xs font-medium"
            style={{
              backgroundColor: includeSolutions
                ? 'var(--nb-accent-soft)'
                : 'var(--nb-surface)',
              borderColor: includeSolutions
                ? 'var(--nb-accent)'
                : 'var(--nb-border-strong)',
              color: includeSolutions ? 'var(--nb-accent)' : 'var(--nb-text-muted)',
            }}
          >
            <span>Includi soluzioni</span>
            <span
              className="inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors"
              style={{
                backgroundColor: includeSolutions
                  ? 'var(--nb-accent)'
                  : 'var(--nb-border-strong)',
                justifyContent: includeSolutions ? 'flex-end' : 'flex-start',
              }}
              aria-hidden="true"
            >
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: 'var(--nb-surface)' }}
              />
            </span>
          </button>
        </div>

        {/* Scrollable White Paper Preview */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Anteprima scheda di lavoro"
          className="flex-1 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--nb-accent)] md:p-6"
          style={{ backgroundColor: 'var(--nb-bg)' }}
        >
          <article
            id="nablaboard-print-sheet"
            className="mx-auto max-w-[760px] rounded-xl border p-6 shadow-sm md:p-8"
            style={{
              backgroundColor: '#ffffff',
              color: '#111827',
              borderColor: '#d1d5db',
            }}
          >
            {/* Header */}
            <header className="border-b pb-4" style={{ borderColor: '#cbd5e1' }}>
              <div className="text-center">
                <h1 className="text-xl font-bold tracking-tight" style={{ color: '#0f172a' }}>
                  {activeDocument.metadata.title}
                </h1>
                <p className="mt-1 text-xs italic" style={{ color: '#475569' }}>
                  {activeDocument.metadata.subtitle}
                </p>
              </div>

              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs"
                style={{ color: '#1e293b' }}
              >
                {activeDocument.metadata.className ? (
                  <span>
                    <strong>Classe:</strong> {activeDocument.metadata.className}
                  </span>
                ) : null}
                {activeDocument.metadata.date ? (
                  <span>
                    <strong>Data:</strong> {activeDocument.metadata.date}
                  </span>
                ) : null}
                <span>
                  <strong>Nome e Cognome:</strong>{' '}
                  <span
                    className="inline-block w-44 border-b align-bottom"
                    style={{ borderColor: '#64748b' }}
                    aria-hidden="true"
                  />
                </span>
              </div>
            </header>

            {/* Scenario */}
            <section className="mt-5">
              <h2
                className="text-xs font-bold tracking-wider uppercase"
                style={{ color: '#0f172a' }}
              >
                Testo del Problema
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: '#1e293b' }}>
                {activeDocument.scenarioText}
              </p>

              <div
                className="mt-3 rounded-lg border p-3"
                style={{
                  backgroundColor: '#f8fafc',
                  borderColor: '#cbd5e1',
                }}
              >
                <h3
                  className="mb-2 text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: '#334155' }}
                >
                  Dati
                </h3>
                <ul className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                  {activeDocument.givenData.map((item) => (
                    <li
                      key={`${item.label}-${item.symbolLatex}`}
                      className="flex flex-wrap items-baseline gap-1.5"
                      style={{ color: '#0f172a' }}
                    >
                      <span className="font-medium">{item.label}:</span>
                      <MathFormula formula={item.symbolLatex} />
                      {item.value ? <span>= {item.value}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Questions */}
            <section className="mt-6">
              <h2
                className="mb-3 text-xs font-bold tracking-wider uppercase"
                style={{ color: '#0f172a' }}
              >
                Quesiti
              </h2>
              <ol className="flex flex-col gap-3.5 text-sm">
                {activeDocument.questions.map((q) => (
                  <li
                    key={q.number}
                    className="nb-print-question rounded-lg border p-3"
                    style={{ borderColor: '#e2e8f0' }}
                  >
                    <div className="flex gap-2">
                      <span className="font-bold" style={{ color: '#0f172a' }}>
                        {q.number}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="leading-snug" style={{ color: '#1e293b' }}>
                          {q.prompt}
                        </p>
                        {q.promptLatex ? (
                          <div className="mt-2 overflow-x-auto text-center text-xs sm:text-sm">
                            <MathFormula display formula={q.promptLatex} />
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Solutions (conditional) */}
            {activeDocument.metadata.includeSolutions ? (
              <section
                className="mt-7 border-t pt-5"
                style={{ borderColor: '#cbd5e1' }}
                data-testid="worksheet-solutions-section"
              >
                <h2
                  className="mb-3 text-xs font-bold tracking-wider uppercase"
                  style={{ color: '#0f172a' }}
                >
                  Soluzioni e Svolgimento
                </h2>
                <ol className="flex flex-col gap-3 text-xs sm:text-sm">
                  {activeDocument.questions.map((q) => (
                    <li
                      key={`sol-${q.number}`}
                      className="nb-print-question rounded-lg border p-3"
                      style={{
                        backgroundColor: '#f8fafc',
                        borderColor: '#cbd5e1',
                      }}
                    >
                      <div className="flex gap-2">
                        <span className="font-bold" style={{ color: '#0f172a' }}>
                          {q.number}.
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="leading-snug" style={{ color: '#334155' }}>
                            {q.solution}
                          </p>
                          {q.solutionLatex ? (
                            <div className="mt-2 overflow-x-auto text-center text-xs sm:text-sm">
                              <MathFormula display formula={q.solutionLatex} />
                            </div>
                          ) : null}
                          <p className="mt-2 text-xs font-semibold" style={{ color: '#0f172a' }}>
                            Risposta: {q.answer}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {/* Footer */}
            <footer
              className="mt-8 border-t pt-3 text-center text-[11px]"
              style={{
                borderColor: '#cbd5e1',
                color: '#475569',
              }}
            >
              {activeDocument.footerText}
            </footer>
          </article>
        </div>

        {/* Action Buttons Footer */}
        <div
          className="nb-no-print flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 md:px-5"
          style={{
            backgroundColor: 'var(--nb-surface)',
            borderColor: 'var(--nb-border)',
          }}
        >
          <span role="status" aria-live="polite" className="sr-only">
            {copied ? 'Codice LaTeX copiato negli appunti' : ''}
          </span>

          <button
            type="button"
            onClick={handleCopyLatex}
            className="nb-theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:opacity-85"
            style={{
              backgroundColor: 'var(--nb-surface-muted)',
              borderColor: 'var(--nb-border-strong)',
              color: 'var(--nb-text)',
            }}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copiato!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copia LaTeX</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadLatex}
            className="nb-theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold hover:opacity-85"
            style={{
              backgroundColor: 'var(--nb-surface-muted)',
              borderColor: 'var(--nb-border-strong)',
              color: 'var(--nb-text)',
            }}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Scarica .tex</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="nb-theme-transition inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold hover:opacity-90"
            style={{
              backgroundColor: 'var(--nb-accent)',
              color: 'var(--nb-surface)',
            }}
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Stampa / Salva PDF</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof globalThis.document === 'undefined') {
    return modalContent;
  }

  return createPortal(modalContent, globalThis.document.body);
}
