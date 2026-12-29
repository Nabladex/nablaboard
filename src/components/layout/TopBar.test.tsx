import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { AppShell } from './AppShell';
import { TopBar } from './TopBar';

describe('Theme toggle accessible names (WCAG 2.2 SC 2.5.3)', () => {
  beforeEach(() => {
    useAppStore.setState({
      theme: 'paper',
      isFullscreen: false,
      isSidebarOpen: true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('prefixes TopBar theme toggle aria-label with exact visible button text', () => {
    render(<TopBar />);

    const graphPaperBtn = screen.getByRole('button', {
      name: 'Carta Millimetrata, passa al tema Lavagna',
    });
    expect(graphPaperBtn.textContent?.trim()).toBe('Carta Millimetrata');
    expect(graphPaperBtn.getAttribute('aria-label')?.startsWith('Carta Millimetrata')).toBe(
      true,
    );

    fireEvent.click(graphPaperBtn);

    const chalkboardBtn = screen.getByRole('button', {
      name: 'Lavagna, passa al tema Carta Millimetrata',
    });
    expect(chalkboardBtn.textContent?.trim()).toBe('Lavagna');
    expect(chalkboardBtn.getAttribute('aria-label')?.startsWith('Lavagna')).toBe(true);
  });

  it('prefixes AppShell fullscreen toolbar theme toggle aria-label with exact visible text', () => {
    useAppStore.setState({
      theme: 'paper',
      isFullscreen: true,
    });

    render(<AppShell />);

    const graphPaperBtn = screen.getByRole('button', {
      name: 'Carta, passa al tema Lavagna',
    });
    expect(graphPaperBtn.textContent?.trim()).toBe('Carta');
    expect(graphPaperBtn.getAttribute('aria-label')?.startsWith('Carta')).toBe(true);

    fireEvent.click(graphPaperBtn);

    const chalkboardBtn = screen.getByRole('button', {
      name: 'Lavagna, passa al tema Carta Millimetrata',
    });
    expect(chalkboardBtn.textContent?.trim()).toBe('Lavagna');
    expect(chalkboardBtn.getAttribute('aria-label')?.startsWith('Lavagna')).toBe(true);
  });
});
