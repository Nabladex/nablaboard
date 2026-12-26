import { beforeEach, describe, expect, it } from 'vitest';
import { BRAND } from '../config/brand';
import { useAppStore } from './useAppStore';

describe('useAppStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.setAttribute('data-theme', 'paper');
    useAppStore.setState({
      theme: 'paper',
      activeSimulation: 'projectile-motion',
      isFullscreen: false,
      isSidebarOpen: true,
    });
  });

  it('has expected Wave 0 defaults', () => {
    const state = useAppStore.getState();
    expect(state.theme).toBe('paper');
    expect(state.activeSimulation).toBe('projectile-motion');
    expect(state.isFullscreen).toBe(false);
    expect(state.isSidebarOpen).toBe(true);
  });

  it('toggles theme, persists to localStorage, and updates html data-theme', () => {
    useAppStore.getState().toggleTheme();

    expect(useAppStore.getState().theme).toBe('chalkboard');
    expect(window.localStorage.getItem(BRAND.storageKeys.theme)).toBe('chalkboard');
    expect(document.documentElement.getAttribute('data-theme')).toBe('chalkboard');

    useAppStore.getState().setTheme('paper');

    expect(useAppStore.getState().theme).toBe('paper');
    expect(window.localStorage.getItem(BRAND.storageKeys.theme)).toBe('paper');
    expect(document.documentElement.getAttribute('data-theme')).toBe('paper');
  });

  it('updates activeSimulation, fullscreen, and sidebar states', () => {
    useAppStore.getState().setActiveSimulation('calculus');
    expect(useAppStore.getState().activeSimulation).toBe('calculus');

    useAppStore.getState().toggleFullscreen();
    expect(useAppStore.getState().isFullscreen).toBe(true);

    useAppStore.getState().toggleSidebar();
    expect(useAppStore.getState().isSidebarOpen).toBe(false);
  });
});
