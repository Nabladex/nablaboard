import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useAppStore } from '../../store/useAppStore';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

type MediaChangeListener = (event: MediaQueryListEvent) => void;

function mockMatchMedia(initialMatchesDesktop: boolean) {
  let matches = initialMatchesDesktop;
  const listeners = new Set<MediaChangeListener>();

  const mql: MediaQueryList = {
    get matches() {
      return matches;
    },
    media: '(min-width: 1024px)',
    onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === 'function') {
        listeners.add(listener as MediaChangeListener);
      }
    },
    removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === 'function') {
        listeners.delete(listener as MediaChangeListener);
      }
    },
    addListener: (listener: MediaChangeListener) => {
      listeners.add(listener);
    },
    removeListener: (listener: MediaChangeListener) => {
      listeners.delete(listener);
    },
    dispatchEvent: () => true,
  };

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockReturnValue(mql),
  });

  return {
    setDesktopMatches(nextMatches: boolean) {
      matches = nextMatches;
      const event = { matches: nextMatches, media: '(min-width: 1024px)' } as MediaQueryListEvent;
      for (const listener of listeners) {
        listener(event);
      }
    },
  };
}

function LayoutHarness() {
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  return (
    <div>
      <TopBar menuButtonRef={menuButtonRef} />
      <div className="relative flex min-h-0 flex-1">
        <Sidebar menuButtonRef={menuButtonRef} />
        <main>
          <button type="button">Controllo simulazione</button>
        </main>
      </div>
    </div>
  );
}

beforeEach(() => {
  useAppStore.setState({
    theme: 'paper',
    activeSimulation: 'projectile-motion',
    isFullscreen: false,
    isSidebarOpen: false,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Sidebar mobile modal dialog & focus trap', () => {
  it('exposes modal dialog semantics, moves initial focus inside, and traps Tab/Shift+Tab on mobile', () => {
    mockMatchMedia(false);

    render(<LayoutHarness />);

    const menuButton = screen.getByRole('button', { name: /apri barra laterale/i });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton).toHaveAttribute('aria-controls', 'nb-sidebar');

    menuButton.focus();
    fireEvent.click(menuButton);

    const dialog = screen.getByRole('dialog', { name: 'Menu di navigazione' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');

    const closeButton = screen.getByRole('button', { name: /chiudi menu di navigazione/i });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(closeButton);

    // Collect focusable elements inside the dialog
    const focusables = dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled])',
    );
    expect(focusables.length).toBeGreaterThan(1);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    expect(first).toBe(closeButton);

    // Shift+Tab from first element wraps to last element
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    // Tab from last element wraps back to first element
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    // If focus moves outside the dialog, Tab pulls it back inside
    menuButton.focus();
    expect(dialog.contains(document.activeElement)).toBe(false);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
  });

  it('closes on Escape, backdrop click, close button, and simulation selection while restoring focus to menu toggle', () => {
    mockMatchMedia(false);

    render(<LayoutHarness />);
    const menuButton = screen.getByRole('button', { name: /apri barra laterale/i });

    // 1. Escape dismissal
    menuButton.focus();
    fireEvent.click(menuButton);
    expect(screen.getByRole('dialog', { name: 'Menu di navigazione' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(menuButton);

    // 2. Close button dismissal
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByRole('button', { name: /chiudi menu di navigazione/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(menuButton);

    // 3. Backdrop click dismissal
    fireEvent.click(menuButton);
    const backdrop = document.querySelector('.fixed.inset-0.z-30');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(menuButton);

    // 4. Simulation selection dismissal
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByRole('button', { name: /oscillatore armonico/i }));
    expect(useAppStore.getState().activeSimulation).toBe('harmonic-oscillator');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(menuButton);
  });

  it('releases modal semantics and focus trap when resizing from mobile to desktop while open', () => {
    const media = mockMatchMedia(false);

    render(<LayoutHarness />);
    const menuButton = screen.getByRole('button', { name: /apri barra laterale/i });
    menuButton.focus();
    fireEvent.click(menuButton);

    expect(screen.getByRole('dialog', { name: 'Menu di navigazione' })).toBeInTheDocument();

    // Resize to desktop (>= 1024px)
    act(() => {
      media.setDesktopMatches(true);
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const sidebar = document.getElementById('nb-sidebar');
    expect(sidebar).not.toBeNull();
    expect(sidebar).not.toHaveAttribute('role');
    expect(sidebar).not.toHaveAttribute('aria-modal');
    expect(sidebar).toHaveAttribute('aria-label', 'Moduli di simulazione');
    expect(
      screen.queryByRole('button', { name: /chiudi menu di navigazione/i }),
    ).not.toBeInTheDocument();

    // Escape should NOT close the static desktop sidebar
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useAppStore.getState().isSidebarOpen).toBe(true);
    expect(document.getElementById('nb-sidebar')).not.toBeNull();
  });

  it('keeps desktop sidebar static with no dialog semantics or focus trap', () => {
    mockMatchMedia(true);
    useAppStore.setState({ isSidebarOpen: true });

    render(<LayoutHarness />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const sidebar = document.getElementById('nb-sidebar');
    expect(sidebar).not.toBeNull();
    expect(sidebar).toHaveAttribute('aria-label', 'Moduli di simulazione');
    expect(sidebar).not.toHaveAttribute('aria-modal');
    expect(
      screen.queryByRole('button', { name: /chiudi menu di navigazione/i }),
    ).not.toBeInTheDocument();

    // Escape does not close desktop sidebar
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useAppStore.getState().isSidebarOpen).toBe(true);

    // Selecting a simulation does not close desktop sidebar
    fireEvent.click(screen.getByRole('button', { name: /derivate e integrali/i }));
    expect(useAppStore.getState().activeSimulation).toBe('calculus');
    expect(useAppStore.getState().isSidebarOpen).toBe(true);
  });

  it('renders the sidebar version label at full muted-text opacity for WCAG AA contrast', () => {
    mockMatchMedia(true);
    useAppStore.setState({ isSidebarOpen: true });

    render(<LayoutHarness />);

    const versionLabel = screen.getByText(/v\d+\.\d+/i);
    expect(versionLabel).toBeInTheDocument();
    expect(versionLabel.className).not.toContain('opacity-');
  });

  it('enables vertical scrolling without compressing module or footer wrappers on short viewports (WCAG 1.4.10 Reflow)', () => {
    mockMatchMedia(true);
    useAppStore.setState({ isSidebarOpen: true });

    render(<LayoutHarness />);

    const sidebar = document.getElementById('nb-sidebar');
    expect(sidebar).not.toBeNull();
    expect(sidebar).toHaveClass(
      'flex',
      'w-64',
      'shrink-0',
      'flex-col',
      'justify-between',
      'min-h-0',
      'overflow-y-auto',
    );

    // Direct flex children (module list wrapper and footer wrapper) must not shrink when scrolling
    const directChildren = Array.from(sidebar!.children);
    expect(directChildren).toHaveLength(2);
    for (const child of directChildren) {
      expect(child).toHaveClass('shrink-0');
    }

    // All module buttons (including the last module) and footer remain accessible inside the scrollable sidebar
    const calculusButton = screen.getByRole('button', { name: /derivate e integrali/i });
    const footer = sidebar!.querySelector('footer');
    expect(sidebar).toContainElement(calculusButton);
    expect(footer).not.toBeNull();
    expect(footer).toHaveTextContent(/by Nabladex/i);

    // Simulate a 1280x256 short viewport where sidebar content overflows vertically and scrolls
    Object.defineProperty(sidebar!, 'clientHeight', { configurable: true, value: 200 });
    Object.defineProperty(sidebar!, 'scrollHeight', { configurable: true, value: 326 });
    sidebar!.scrollTop = 126;
    fireEvent.scroll(sidebar!);
    expect(sidebar!.scrollTop).toBe(126);
    expect(sidebar!.scrollHeight).toBeGreaterThan(sidebar!.clientHeight);
  });

  it('marks sibling header and main as inert and aria-hidden="true" while mobile drawer is open, and clears on close or desktop resize', () => {
    const media = mockMatchMedia(false);

    render(<LayoutHarness />);

    const header = document.querySelector('header');
    const main = document.querySelector('main');
    expect(header).not.toBeNull();
    expect(main).not.toBeNull();
    expect(header).not.toHaveAttribute('inert');
    expect(header).not.toHaveAttribute('aria-hidden');
    expect(main).not.toHaveAttribute('inert');
    expect(main).not.toHaveAttribute('aria-hidden');

    const menuButton = screen.getByRole('button', { name: /apri barra laterale/i });
    menuButton.focus();
    fireEvent.click(menuButton);

    const dialog = screen.getByRole('dialog', { name: 'Menu di navigazione' });
    const backdrop = document.querySelector('[data-modal-backdrop="true"]');
    expect(dialog).not.toHaveAttribute('inert');
    expect(backdrop).not.toHaveAttribute('inert');
    expect(header).toHaveAttribute('inert');
    expect(header).toHaveAttribute('aria-hidden', 'true');
    expect(main).toHaveAttribute('inert');
    expect(main).toHaveAttribute('aria-hidden', 'true');

    // Closing via Escape clears inert and aria-hidden on header and main
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(header).not.toHaveAttribute('inert');
    expect(header).not.toHaveAttribute('aria-hidden');
    expect(main).not.toHaveAttribute('inert');
    expect(main).not.toHaveAttribute('aria-hidden');

    // Re-open on mobile, then resize to desktop
    fireEvent.click(menuButton);
    expect(header).toHaveAttribute('inert');
    expect(header).toHaveAttribute('aria-hidden', 'true');
    expect(main).toHaveAttribute('inert');
    expect(main).toHaveAttribute('aria-hidden', 'true');

    act(() => {
      media.setDesktopMatches(true);
    });

    expect(header).not.toHaveAttribute('inert');
    expect(header).not.toHaveAttribute('aria-hidden');
    expect(main).not.toHaveAttribute('inert');
    expect(main).not.toHaveAttribute('aria-hidden');
  });
});
