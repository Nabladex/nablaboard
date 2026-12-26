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
});
