import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PROJECTILE_PRESETS } from '../../engine';
import { buildProjectileWorksheet } from '../../utils/worksheetExport';
import { WorksheetExportModal } from './WorksheetExportModal';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WorksheetExportModal', () => {
  it('renders the printable worksheet preview with KaTeX formulas and toggles solutions', () => {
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
    expect(sheet?.querySelector('.katex')).not.toBeNull();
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
});
