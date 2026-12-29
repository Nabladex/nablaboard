import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BRAND } from '../../config/brand';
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

describe('TopBar text resize layout (WCAG 1.4.4)', () => {
  it('allows the header to grow vertically and wrap controls', () => {
    render(<TopBar />);

    const header = screen.getByRole('banner');
    expect(header).toHaveClass('min-h-14', 'flex-wrap', 'py-2', 'gap-x-3', 'gap-y-2');
    expect(header).not.toHaveClass('h-14');
  });

  it('prevents the sidebar toggle button from compressing horizontally', () => {
    render(<TopBar />);

    const sidebarButton = screen.getByRole('button', { name: 'Apri barra laterale' });
    expect(sidebarButton).toHaveClass('h-9', 'w-9', 'shrink-0');
  });

  it('renders brand name and subtitle without truncation inside a wrapping container', () => {
    render(<TopBar />);

    const brandName = screen.getByText(BRAND.name);
    const brandSubtitle = screen.getByText(BRAND.subtitle);

    expect(brandName).not.toHaveClass('truncate');
    expect(brandSubtitle).not.toHaveClass('truncate');
    expect(brandName.parentElement).toHaveClass('flex-wrap', 'gap-x-2', 'gap-y-0.5');
    expect(brandSubtitle.parentElement).toBe(brandName.parentElement);
  });
});
