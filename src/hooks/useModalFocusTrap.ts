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

const NON_INTERACTIVE_TAG_NAMES = new Set([
  'SCRIPT',
  'STYLE',
  'LINK',
  'META',
  'NOSCRIPT',
  'TEMPLATE',
]);

const LIVE_REGION_ROLES = new Set(['status', 'alert', 'log', 'marquee', 'timer']);

interface SiblingInertSnapshot {
  element: HTMLElement;
  hadInertAttribute: boolean;
  previousInertAttribute: string | null;
  previousInertProperty: boolean;
  previousAriaHidden: string | null;
}

function isLiveRegionElement(element: HTMLElement): boolean {
  const ariaLive = element.getAttribute('aria-live');
  if (ariaLive && ariaLive.toLowerCase() !== 'off') {
    return true;
  }
  const role = element.getAttribute('role');
  if (role && LIVE_REGION_ROLES.has(role.toLowerCase())) {
    return true;
  }
  return false;
}

function shouldSkipInertSibling(element: HTMLElement): boolean {
  if (NON_INTERACTIVE_TAG_NAMES.has(element.tagName)) {
    return true;
  }
  if (element.hasAttribute('data-modal-backdrop')) {
    return true;
  }
  if (isLiveRegionElement(element)) {
    return true;
  }
  return false;
}

function applyInertToBackgroundSiblings(dialogEl: HTMLElement): () => void {
  const docBody = dialogEl.ownerDocument?.body;
  if (!docBody) {
    return () => {};
  }

  const snapshots: SiblingInertSnapshot[] = [];
  let current: HTMLElement | null = dialogEl;

  while (current && current !== docBody) {
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) {
      break;
    }

    for (const child of Array.from(parent.children)) {
      if (child === current || !(child instanceof HTMLElement)) {
        continue;
      }
      if (shouldSkipInertSibling(child)) {
        continue;
      }

      const hadInertAttribute = child.hasAttribute('inert');
      const previousInertAttribute = child.getAttribute('inert');
      const previousInertProperty =
        'inert' in child ? Boolean(child.inert) : hadInertAttribute;
      const previousAriaHidden = child.getAttribute('aria-hidden');

      snapshots.push({
        element: child,
        hadInertAttribute,
        previousInertAttribute,
        previousInertProperty,
        previousAriaHidden,
      });

      child.inert = true;
      child.setAttribute('inert', '');
      child.setAttribute('aria-hidden', 'true');
    }

    current = parent;
  }

  return () => {
    for (let i = snapshots.length - 1; i >= 0; i -= 1) {
      const snapshot = snapshots[i];
      if (snapshot.hadInertAttribute) {
        snapshot.element.setAttribute('inert', snapshot.previousInertAttribute ?? '');
      } else {
        snapshot.element.removeAttribute('inert');
      }
      if ('inert' in snapshot.element) {
        snapshot.element.inert = snapshot.previousInertProperty;
      }

      if (snapshot.previousAriaHidden === null) {
        snapshot.element.removeAttribute('aria-hidden');
      } else {
        snapshot.element.setAttribute('aria-hidden', snapshot.previousAriaHidden);
      }
    }
  };
}

/**
 * Traps Tab/Shift+Tab focus within a modal dialog, marks non-ancestor
 * background siblings as inert + aria-hidden="true" while active, moves
 * initial focus inside when opened, handles Escape to close, and restores
 * sibling attributes and trigger focus on close.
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

    const restoreInertSiblings = dialogRef.current
      ? applyInertToBackgroundSiblings(dialogRef.current)
      : () => {};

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
      restoreInertSiblings();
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
