import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { AppShell } from './AppShell';
import { TopBar } from './TopBar';

beforeEach(() => {
  useAppStore.setState({
    theme: 'paper',
    isFullscreen: false,
    isSidebarOpen: false,
  });
});

afterEach(() => {
  cleanup();
});

describe('Theme toggle accessible name (WCAG 2.5.3)', () => {
  it('uses consistent visible text "Lavagna" with aria-pressed and title in TopBar', () => {
    render(<TopBar />);

    const themeButton = screen.getByRole('button', { name: 'Lavagna' });
    expect(themeButton).not.toHaveAttribute('aria-label');
    expect(themeButton).toHaveAttribute('aria-pressed', 'false');
    expect(themeButton).toHaveAttribute('title', 'Passa al tema Lavagna');
    expect(themeButton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(themeButton);

    expect(themeButton).toHaveAccessibleName('Lavagna');
    expect(themeButton).toHaveAttribute('aria-pressed', 'true');
    expect(themeButton).toHaveAttribute('title', 'Passa al tema Carta Millimetrata');
    expect(themeButton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('uses consistent visible text "Lavagna" with aria-pressed and title in AppShell fullscreen toolbar', () => {
    useAppStore.setState({ isFullscreen: true, theme: 'paper' });
    render(<AppShell />);

    const themeButton = screen.getByRole('button', { name: 'Lavagna' });
    expect(themeButton).not.toHaveAttribute('aria-label');
    expect(themeButton).toHaveAttribute('aria-pressed', 'false');
    expect(themeButton).toHaveAttribute('title', 'Passa al tema Lavagna');
    expect(themeButton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(themeButton);

    expect(themeButton).toHaveAccessibleName('Lavagna');
    expect(themeButton).toHaveAttribute('aria-pressed', 'true');
    expect(themeButton).toHaveAttribute('title', 'Passa al tema Carta Millimetrata');
    expect(themeButton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
