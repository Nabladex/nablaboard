import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useModalFocusTrap } from './useModalFocusTrap';

afterEach(() => {
  cleanup();
});

function NestedDialogHarness() {
  const [firstOpen, setFirstOpen] = useState(false);
  const [secondOpen, setSecondOpen] = useState(false);

  const firstDialogRef = useRef<HTMLDivElement | null>(null);
  const firstCloseRef = useRef<HTMLButtonElement | null>(null);
  const secondDialogRef = useRef<HTMLDivElement | null>(null);
  const secondCloseRef = useRef<HTMLButtonElement | null>(null);

  useModalFocusTrap(firstOpen, firstDialogRef, firstCloseRef, () => setFirstOpen(false));
  useModalFocusTrap(secondOpen, secondDialogRef, secondCloseRef, () => setSecondOpen(false));

  return (
    <div data-testid="app-shell">
      <header data-testid="app-header">Header</header>
      <div data-testid="pre-hidden" aria-hidden="true">
        Decorative
      </div>
      <div data-testid="live-status" role="status" aria-live="polite">
        Live status
      </div>
      <main data-testid="app-main">
        <button type="button" onClick={() => setFirstOpen(true)}>
          Open First
        </button>
      </main>

      {firstOpen
        ? createPortal(
            <div
              ref={firstDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="First dialog"
              tabIndex={-1}
            >
              <button ref={firstCloseRef} type="button" onClick={() => setFirstOpen(false)}>
                Close First
              </button>
              <button type="button" onClick={() => setSecondOpen(true)}>
                Open Second
              </button>
            </div>,
            document.body,
          )
        : null}

      {secondOpen
        ? createPortal(
            <div
              ref={secondDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="Second dialog"
              tabIndex={-1}
            >
              <button ref={secondCloseRef} type="button" onClick={() => setSecondOpen(false)}>
                Close Second
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

describe('useModalFocusTrap sibling inert & aria-hidden containment', () => {
  it('skips live regions and dialog ancestors, and preserves pre-existing attributes across nested dialogs', () => {
    const rootEl = document.createElement('div');
    rootEl.id = 'root';
    document.body.appendChild(rootEl);

    const bodyLiveRegion = document.createElement('div');
    bodyLiveRegion.setAttribute('role', 'status');
    bodyLiveRegion.setAttribute('aria-live', 'polite');
    document.body.appendChild(bodyLiveRegion);

    const bodyPreHidden = document.createElement('div');
    bodyPreHidden.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bodyPreHidden);

    try {
      render(<NestedDialogHarness />, { container: rootEl });

      const openFirst = screen.getByRole('button', { name: 'Open First' });
      openFirst.focus();
      fireEvent.click(openFirst);

      const firstDialog = screen.getByRole('dialog', { name: 'First dialog' });
      expect(firstDialog).not.toHaveAttribute('inert');
      expect(firstDialog).not.toHaveAttribute('aria-hidden');

      // #root is marked inert and aria-hidden="true"
      expect(rootEl).toHaveAttribute('inert');
      expect(rootEl).toHaveAttribute('aria-hidden', 'true');

      // Live region sibling is skipped
      expect(bodyLiveRegion).not.toHaveAttribute('inert');
      expect(bodyLiveRegion).not.toHaveAttribute('aria-hidden');

      // Pre-hidden sibling gets inert while keeping aria-hidden="true"
      expect(bodyPreHidden).toHaveAttribute('inert');
      expect(bodyPreHidden).toHaveAttribute('aria-hidden', 'true');

      // Open nested second dialog
      fireEvent.click(screen.getByRole('button', { name: 'Open Second' }));
      const secondDialog = screen.getByRole('dialog', { name: 'Second dialog' });
      expect(secondDialog).not.toHaveAttribute('inert');
      expect(firstDialog).toHaveAttribute('inert');
      expect(firstDialog).toHaveAttribute('aria-hidden', 'true');
      expect(rootEl).toHaveAttribute('inert');
      expect(rootEl).toHaveAttribute('aria-hidden', 'true');

      // Close second dialog: first dialog is restored, #root stays inert for first dialog
      fireEvent.click(screen.getByRole('button', { name: 'Close Second' }));
      expect(screen.queryByRole('dialog', { name: 'Second dialog' })).not.toBeInTheDocument();
      expect(firstDialog).not.toHaveAttribute('inert');
      expect(firstDialog).not.toHaveAttribute('aria-hidden');
      expect(rootEl).toHaveAttribute('inert');
      expect(rootEl).toHaveAttribute('aria-hidden', 'true');

      // Close first dialog: #root is cleared, pre-hidden keeps its original aria-hidden="true"
      fireEvent.click(screen.getByRole('button', { name: 'Close First' }));
      expect(screen.queryByRole('dialog', { name: 'First dialog' })).not.toBeInTheDocument();
      expect(rootEl).not.toHaveAttribute('inert');
      expect(rootEl).not.toHaveAttribute('aria-hidden');
      expect(bodyPreHidden).not.toHaveAttribute('inert');
      expect(bodyPreHidden).toHaveAttribute('aria-hidden', 'true');
      expect(document.activeElement).toBe(openFirst);
    } finally {
      bodyLiveRegion.remove();
      bodyPreHidden.remove();
      rootEl.remove();
    }
  });
});
