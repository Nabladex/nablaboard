import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PROJECTILE_PRESETS } from '../../engine';
import * as katexLoader from '../../utils/katexLoader';
import { buildProjectileWorksheet } from '../../utils/worksheetExport';
import { WorksheetExportModal } from './WorksheetExportModal';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WorksheetExportModal', () => {
  it('renders the printable worksheet preview with KaTeX formulas and toggles solutions', async () => {
    const buildDoc = (overrides: { title?: string; className?: string; includeSolutions?: boolean }) =>
      buildProjectileWorksheet(PROJECTILE_PRESETS[0].params, overrides);

    render(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        buildDocument={buildDoc}
      />,
    );

    const sheet = document.getElementById('nablaboard-print-sheet');
    expect(sheet).not.toBeNull();
    await waitFor(() => {
      expect(sheet?.querySelector('.katex')).not.toBeNull();
    });
    expect(screen.getByTestId('worksheet-solutions-section')).toBeInTheDocument();

    const toggle = screen.getByRole('switch', { name: /includi soluzioni/i });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('worksheet-solutions-section')).not.toBeInTheDocument();
  });

  it('updates title and className overrides in the live preview', () => {
    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    render(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        document={doc}
      />,
    );

    fireEvent.change(screen.getByLabelText(/titolo scheda/i), {
      target: { value: 'Verifica di Fisica' },
    });
    fireEvent.change(screen.getByLabelText(/classe \/ sezione/i), {
      target: { value: '4ª Liceo Scientifico' },
    });

    expect(screen.getByText('Verifica di Fisica')).toBeInTheDocument();
    expect(screen.getByText(/4ª Liceo Scientifico/)).toBeInTheDocument();
  });

  it('handles Print, Download .tex, and Copy LaTeX button clicks without errors', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:nablaboard-test');
    const revokeObjectURLSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    render(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        document={doc}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /stampa \/ salva pdf/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /scarica \.tex/i }));
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /copia latex/i }));
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Copiato!')).toBeInTheDocument();
  });

  it('moves initial focus inside the dialog and traps Tab and Shift+Tab cycling', () => {
    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Apri esportazione
          </button>
          <WorksheetExportModal
            isOpen={open}
            onClose={() => setOpen(false)}
            document={doc}
          />
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Apri esportazione' });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog');
    const closeBtn = screen.getByRole('button', { name: /chiudi finestra esportazione/i });
    const printBtn = screen.getByRole('button', { name: /stampa \/ salva pdf/i });

    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from first focusable element wraps to last
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(printBtn);

    // Tab from last focusable element wraps back to first
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    // If focus somehow moves outside the dialog, Tab pulls it back in
    opener.focus();
    expect(dialog.contains(document.activeElement)).toBe(false);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
  });

  it('restores focus to the opener when closing via Escape, close button, or backdrop', () => {
    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Esporta scheda
          </button>
          <WorksheetExportModal
            isOpen={open}
            onClose={() => setOpen(false)}
            document={doc}
          />
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Esporta scheda' });

    // 1. Close via Escape
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);

    // 2. Close via close button
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: /chiudi finestra esportazione/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);

    // 3. Close via backdrop click
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);
  });

  it('does not throw if the opener element unmounts before modal closes', () => {
    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    function Harness() {
      const [showOpener, setShowOpener] = useState(true);
      const [open, setOpen] = useState(false);
      return (
        <div>
          {showOpener ? (
            <button
              type="button"
              onClick={() => {
                setOpen(true);
                setShowOpener(false);
              }}
            >
              Apri e rimuovi
            </button>
          ) : null}
          <WorksheetExportModal
            isOpen={open}
            onClose={() => setOpen(false)}
            document={doc}
          />
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Apri e rimuovi' });
    opener.focus();
    fireEvent.click(opener);

    expect(opener.isConnected).toBe(false);
    expect(() => fireEvent.keyDown(window, { key: 'Escape' })).not.toThrow();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders a keyboard-focusable scrollable preview region', () => {
    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    render(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        document={doc}
      />,
    );

    const previewRegion = screen.getByRole('region', {
      name: 'Anteprima scheda di lavoro',
    });
    expect(previewRegion).toHaveAttribute('tabindex', '0');
    previewRegion.focus();
    expect(document.activeElement).toBe(previewRegion);
  });

  it('announces LaTeX copy feedback in a persistent polite status live region', async () => {
    vi.useFakeTimers();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    render(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        document={doc}
      />,
    );

    // Live region is mounted before copy action with empty text
    const statusRegion = screen.getByRole('status');
    expect(statusRegion).toHaveAttribute('aria-live', 'polite');
    expect(statusRegion).toHaveClass('sr-only');
    expect(statusRegion).toHaveTextContent('');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copia latex/i }));
    });

    expect(statusRegion).toHaveTextContent('Codice LaTeX copiato negli appunti');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(statusRegion).toHaveTextContent('');
    vi.useRealTimers();
  });

  it('skips buildDocument while closed, invokes it once on open, and zero times across keystrokes and solution toggles', () => {
    const buildDocSpy = vi.fn(
      (overrides: { title?: string; className?: string; includeSolutions?: boolean }) =>
        buildProjectileWorksheet(PROJECTILE_PRESETS[0].params, overrides),
    );

    const { rerender } = render(
      <WorksheetExportModal
        isOpen={false}
        onClose={() => {}}
        buildDocument={buildDocSpy}
      />,
    );

    expect(buildDocSpy).toHaveBeenCalledTimes(0);

    rerender(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        buildDocument={buildDocSpy}
      />,
    );

    expect(buildDocSpy).toHaveBeenCalledTimes(1);
    expect(buildDocSpy).toHaveBeenCalledWith({});

    const defaultTitle = 'Scheda Esercizi — Moto Parabolico';
    const titleInput = screen.getByLabelText(/titolo scheda/i);
    const classInput = screen.getByLabelText(/classe \/ sezione/i);
    const toggle = screen.getByRole('switch', { name: /includi soluzioni/i });

    expect(titleInput).toHaveAttribute('placeholder', defaultTitle);

    // 20 title keystrokes
    let typedTitle = '';
    for (let i = 0; i < 20; i++) {
      typedTitle += String.fromCharCode(65 + (i % 26));
      fireEvent.change(titleInput, { target: { value: typedTitle } });
    }
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(typedTitle);
    expect(titleInput).toHaveAttribute('placeholder', defaultTitle);

    // Class keystrokes
    fireEvent.change(classInput, { target: { value: '5ª' } });
    fireEvent.change(classInput, { target: { value: '5ª B' } });
    expect(screen.getByText(/5ª B/)).toBeInTheDocument();

    // Solution toggles
    fireEvent.click(toggle);
    expect(screen.queryByTestId('worksheet-solutions-section')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByTestId('worksheet-solutions-section')).toBeInTheDocument();

    // Clearing title and class back to whitespace restores default title and clears className
    fireEvent.change(titleInput, { target: { value: '   ' } });
    fireEvent.change(classInput, { target: { value: '   ' } });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(defaultTitle);
    expect(screen.queryByText(/Classe:/)).not.toBeInTheDocument();

    // Still only called once on open
    expect(buildDocSpy).toHaveBeenCalledTimes(1);
  });

  it('recomputes baseDocument once when buildDocument changes while open and preserves active overrides', () => {
    const firstBuild = vi.fn(
      (overrides: { title?: string; className?: string; includeSolutions?: boolean }) =>
        buildProjectileWorksheet(PROJECTILE_PRESETS[0].params, overrides),
    );
    const dragPreset = PROJECTILE_PRESETS.find((p) => p.params.dragCoeff > 0)!;
    const secondBuild = vi.fn(
      (overrides: { title?: string; className?: string; includeSolutions?: boolean }) =>
        buildProjectileWorksheet(dragPreset.params, overrides),
    );

    const { rerender } = render(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        buildDocument={firstBuild}
      />,
    );

    expect(firstBuild).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/titolo scheda/i), {
      target: { value: 'Verifica Personalizzata' },
    });
    expect(firstBuild).toHaveBeenCalledTimes(1);

    rerender(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        buildDocument={secondBuild}
      />,
    );

    expect(secondBuild).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Verifica Personalizzata');
    expect(
      screen.getByText(/resistenza aerodinamica quadratica/i),
    ).toBeInTheDocument();
  });

  it('awaits KaTeX loading before calling window.print() if KaTeX is not loaded yet', async () => {
    const loadedKatex = await katexLoader.loadKatex();
    let resolveDeferred!: (mod: katexLoader.KatexModule) => void;
    const deferred = new Promise<katexLoader.KatexModule>((resolve) => {
      resolveDeferred = resolve;
    });

    vi.spyOn(katexLoader, 'getLoadedKatex').mockReturnValue(null);
    const loadSpy = vi.spyOn(katexLoader, 'loadKatex').mockReturnValue(deferred);
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);
    render(
      <WorksheetExportModal
        isOpen
        onClose={() => {}}
        document={doc}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /stampa \/ salva pdf/i }));
    expect(loadSpy).toHaveBeenCalled();
    expect(printSpy).not.toHaveBeenCalled();

    await act(async () => {
      resolveDeferred(loadedKatex);
      await deferred;
    });

    await waitFor(() => {
      expect(printSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('marks background root container inert and aria-hidden="true" while open and restores on close', () => {
    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    const rootEl = document.createElement('div');
    rootEl.id = 'root';
    document.body.appendChild(rootEl);

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Apri esportazione
          </button>
          <WorksheetExportModal
            isOpen={open}
            onClose={() => setOpen(false)}
            document={doc}
          />
        </div>
      );
    }

    try {
      render(<Harness />, { container: rootEl });
      const opener = screen.getByRole('button', { name: 'Apri esportazione' });

      expect(rootEl).not.toHaveAttribute('inert');
      expect(rootEl).not.toHaveAttribute('aria-hidden');

      opener.focus();
      fireEvent.click(opener);

      const dialog = screen.getByRole('dialog');
      expect(dialog).not.toHaveAttribute('inert');
      expect(rootEl).toHaveAttribute('inert');
      expect(rootEl).toHaveAttribute('aria-hidden', 'true');

      fireEvent.keyDown(window, { key: 'Escape' });

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(rootEl).not.toHaveAttribute('inert');
      expect(rootEl).not.toHaveAttribute('aria-hidden');
      expect(document.activeElement).toBe(opener);
    } finally {
      rootEl.remove();
    }
  });

  it('uses unified vertical scrolling on short viewports while preserving preview region focusability and backdrop click-to-close', () => {
    const onClose = vi.fn();
    const doc = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params);

    render(
      <WorksheetExportModal
        isOpen
        onClose={onClose}
        document={doc}
      />,
    );

    const backdrop = screen.getByRole('dialog');
    expect(backdrop).toHaveClass(
      'nb-print-modal-backdrop',
      'items-start',
      'overflow-y-auto',
      'overscroll-contain',
    );
    expect(backdrop).not.toHaveClass('items-center');

    const shell = backdrop.querySelector('.nb-print-modal-shell');
    expect(shell).not.toBeNull();
    expect(shell).toHaveClass(
      'my-auto',
      'max-h-[92vh]',
      'max-h-[92dvh]',
      'overflow-y-auto',
      'overscroll-contain',
      '[@media(min-height:540px)]:overflow-hidden',
    );
    expect(shell).not.toHaveClass('overflow-hidden');

    const chromeSections = shell!.querySelectorAll(':scope > .nb-no-print');
    expect(chromeSections).toHaveLength(3);
    for (const section of chromeSections) {
      expect(section).toHaveClass('shrink-0');
    }

    const previewRegion = screen.getByRole('region', {
      name: 'Anteprima scheda di lavoro',
    });
    expect(previewRegion).toHaveAttribute('tabindex', '0');
    expect(previewRegion).toHaveClass(
      '[@media(min-height:540px)]:flex-1',
      '[@media(min-height:540px)]:min-h-0',
      '[@media(min-height:540px)]:overflow-y-auto',
    );
    expect(previewRegion).not.toHaveClass('overflow-y-auto');

    // Clicking inside the modal shell must not close the modal
    fireEvent.click(shell!);
    expect(onClose).not.toHaveBeenCalled();

    // Clicking the backdrop directly closes the modal
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
