import { create } from 'zustand';
import { BRAND } from '../config/brand';
import type { SimulationId } from '../simulations/registry';

export type ThemeMode = 'paper' | 'chalkboard';

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'paper' || value === 'chalkboard';
}

function readPersistedTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'paper';
  }
  try {
    const stored = window.localStorage.getItem(BRAND.storageKeys.theme);
    if (isThemeMode(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage access errors.
  }
  return 'paper';
}

function persistTheme(theme: ThemeMode): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(BRAND.storageKeys.theme, theme);
  } catch {
    // Ignore storage access errors.
  }
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', theme === 'chalkboard' ? 'dark' : 'light');
  }
}

export interface AppState {
  theme: ThemeMode;
  activeSimulation: SimulationId;
  isFullscreen: boolean;
  isSidebarOpen: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setActiveSimulation: (id: SimulationId) => void;
  setFullscreen: (isFullscreen: boolean) => void;
  toggleFullscreen: () => void;
  setSidebarOpen: (isOpen: boolean) => void;
  toggleSidebar: () => void;
}

const initialTheme = readPersistedTheme();
applyThemeToDocument(initialTheme);

export const useAppStore = create<AppState>((set) => ({
  theme: initialTheme,
  activeSimulation: 'projectile-motion',
  isFullscreen: false,
  isSidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,

  setTheme: (theme) => {
    persistTheme(theme);
    applyThemeToDocument(theme);
    set({ theme });
  },

  toggleTheme: () =>
    set((state) => {
      const nextTheme: ThemeMode = state.theme === 'paper' ? 'chalkboard' : 'paper';
      persistTheme(nextTheme);
      applyThemeToDocument(nextTheme);
      return { theme: nextTheme };
    }),

  setActiveSimulation: (activeSimulation) => set({ activeSimulation }),

  setFullscreen: (isFullscreen) => set({ isFullscreen }),

  toggleFullscreen: () => set((state) => ({ isFullscreen: !state.isFullscreen })),

  setSidebarOpen: (isSidebarOpen) => set({ isSidebarOpen }),

  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
}));
