import { useEffect, useRef, type RefObject } from 'react';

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

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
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
  restoreFocusRef?: RefObject<HTMLElement | null>,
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
      const restoreTarget =
        restoreFocusRef?.current && restoreFocusRef.current.isConnected
          ? restoreFocusRef.current
          : previouslyFocused;
      if (
        restoreTarget &&
        restoreTarget.isConnected &&
        typeof restoreTarget.focus === 'function'
      ) {
        restoreTarget.focus();
      }
    };
  }, [isActive, dialogRef, initialFocusRef, restoreFocusRef]);
}
