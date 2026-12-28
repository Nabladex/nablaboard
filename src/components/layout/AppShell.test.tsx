import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { AppShell } from './AppShell';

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
  useAppStore.setState({
    theme: 'paper',
    activeSimulation: 'projectile-motion',
    isFullscreen: false,
    isSidebarOpen: false,
  });
});

describe('AppShell', () => {
  it('renders the default ProjectileSimulation synchronously without showing the loading fallback', () => {
    render(<AppShell />);

    expect(screen.queryByText('Caricamento simulazione…')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Moto Parabolico' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Grafico interattivo della traiettoria del moto parabolico',
      }),
    ).toBeInTheDocument();
  });

  it('loads harmonic-oscillator and calculus simulations when activeSimulation changes', async () => {
    render(<AppShell />);

    expect(screen.getByRole('heading', { name: 'Moto Parabolico' })).toBeInTheDocument();

    act(() => {
      useAppStore.getState().setActiveSimulation('harmonic-oscillator');
    });

    expect(
      await screen.findByRole('heading', { name: 'Oscillatore Armonico' }),
    ).toBeInTheDocument();

    act(() => {
      useAppStore.getState().setActiveSimulation('calculus');
    });

    expect(
      await screen.findByRole('heading', { name: 'Derivate e Integrali' }),
    ).toBeInTheDocument();
  });

  it('preserves min-h-0 flex-1 on the workspace row so the desktop sidebar can scroll vertically on short viewports', () => {
    useAppStore.setState({ isSidebarOpen: true });

    render(<AppShell />);

    const sidebar = document.getElementById('nb-sidebar');
    expect(sidebar).not.toBeNull();
    expect(sidebar).toHaveClass('min-h-0', 'overflow-y-auto', 'flex-col', 'justify-between');

    const workspaceRow = sidebar!.parentElement;
    expect(workspaceRow).not.toBeNull();
    expect(workspaceRow).toHaveClass('flex', 'min-h-0', 'flex-1');
    // Must not override default align-items: stretch so #nb-sidebar stretches to the workspace row height
    expect(workspaceRow!.className).not.toMatch(/\bitems-(start|end|center|baseline)\b/);

    // Verify the third module and footer are rendered inside the scrollable sidebar
    expect(
      screen.getByRole('button', { name: /derivate e integrali/i }),
    ).toBeInTheDocument();
    expect(sidebar!.querySelector('footer')).toHaveTextContent(/by Nabladex/i);
  });

  it('does not move focus on initial mount when isFullscreen starts as false', () => {
    const externalButton = document.createElement('button');
    externalButton.textContent = 'External';
    document.body.appendChild(externalButton);
    externalButton.focus();

    try {
      render(<AppShell />);
      expect(document.activeElement).toBe(externalButton);
    } finally {
      externalButton.remove();
    }
  });

  it('renders fullscreen toolbar before main, moves focus into toolbar on enter, and restores focus to TopBar trigger on exit via Esci or Escape', () => {
    render(<AppShell />);

    const fullscreenButton = screen.getByRole('button', {
      name: /attiva modalità lavagna/i,
    });
    fullscreenButton.focus();
    fireEvent.click(fullscreenButton);

    expect(useAppStore.getState().isFullscreen).toBe(true);

    const toolbar = screen.getByRole('toolbar', {
      name: 'Controlli modalità lavagna',
    });
    const main = screen.getByRole('main');
    expect(
      toolbar.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const exitButton = screen.getByRole('button', { name: 'Esci' });
    expect(toolbar.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(exitButton);

    // Exit via Esci button restores focus to TopBar fullscreen trigger
    fireEvent.click(exitButton);
    expect(useAppStore.getState().isFullscreen).toBe(false);
    const restoredTrigger = screen.getByRole('button', {
      name: /attiva modalità lavagna/i,
    });
    expect(document.activeElement).toBe(restoredTrigger);

    // Re-enter fullscreen and exit via Escape key
    fireEvent.click(restoredTrigger);
    expect(useAppStore.getState().isFullscreen).toBe(true);
    expect(
      screen
        .getByRole('toolbar', { name: 'Controlli modalità lavagna' })
        .contains(document.activeElement),
    ).toBe(true);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useAppStore.getState().isFullscreen).toBe(false);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /attiva modalità lavagna/i }),
    );
  });

  it('keeps fullscreen active when Escape closes WorksheetExportModal, then exits fullscreen on a second Escape', async () => {
    render(<AppShell />);

    const fullscreenButton = screen.getByRole('button', {
      name: /attiva modalità lavagna/i,
    });
    fullscreenButton.focus();
    fireEvent.click(fullscreenButton);
    expect(useAppStore.getState().isFullscreen).toBe(true);

    const exportButton = screen.getByRole('button', { name: /esporta scheda/i });
    exportButton.focus();
    fireEvent.click(exportButton);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    // First Escape closes only the modal and keeps fullscreen active
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useAppStore.getState().isFullscreen).toBe(true);
    expect(document.activeElement).toBe(exportButton);

    // Second Escape exits fullscreen and restores focus to TopBar trigger
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useAppStore.getState().isFullscreen).toBe(false);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /attiva modalità lavagna/i }),
    );
  });
});
