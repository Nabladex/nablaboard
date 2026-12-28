import { act, cleanup, render, screen } from '@testing-library/react';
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
});
