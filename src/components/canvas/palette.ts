import { useMemo } from 'react';
import type { ThemeMode } from '../../store/useAppStore';

export interface CanvasPalette {
  surface: string;
  surfaceMuted: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentSecondary: string;
  accentSecondarySoft: string;
  border: string;
  borderStrong: string;
  axisStroke: string;
  gridMajor: string;
  gridMinor: string;
}

export const FALLBACK_PALETTES: Record<ThemeMode, CanvasPalette> = {
  paper: {
    surface: '#ffffff',
    surfaceMuted: '#eef2f6',
    text: '#1e252b',
    textMuted: '#52606d',
    accent: '#1d4ed8',
    accentSoft: 'rgba(29, 78, 216, 0.14)',
    accentSecondary: '#b91c1c',
    accentSecondarySoft: 'rgba(185, 28, 28, 0.16)',
    border: '#d4dce4',
    borderStrong: '#b8c4d0',
    axisStroke: '#64748b',
    gridMajor: 'rgba(29, 78, 216, 0.14)',
    gridMinor: 'rgba(29, 78, 216, 0.06)',
  },
  chalkboard: {
    surface: '#1d2724',
    surfaceMuted: '#222f2b',
    text: '#f0ede4',
    textMuted: '#a6b0aa',
    accent: '#f2d16b',
    accentSoft: 'rgba(242, 209, 107, 0.18)',
    accentSecondary: '#7dd3d8',
    accentSecondarySoft: 'rgba(125, 211, 216, 0.18)',
    border: '#2e3d38',
    borderStrong: '#3f524c',
    axisStroke: '#7f948d',
    gridMajor: 'rgba(240, 237, 228, 0.11)',
    gridMinor: 'rgba(240, 237, 228, 0.05)',
  },
};

export function readCanvasPalette(theme: ThemeMode): CanvasPalette {
  const fallback = FALLBACK_PALETTES[theme];
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const styles = window.getComputedStyle(document.documentElement);
  const pick = (name: string, fb: string): string => {
    const val = styles.getPropertyValue(name).trim();
    return val || fb;
  };
  return {
    surface: pick('--nb-surface', fallback.surface),
    surfaceMuted: pick('--nb-surface-muted', fallback.surfaceMuted),
    text: pick('--nb-text', fallback.text),
    textMuted: pick('--nb-text-muted', fallback.textMuted),
    accent: pick('--nb-accent', fallback.accent),
    accentSoft: pick('--nb-accent-soft', fallback.accentSoft),
    accentSecondary: pick('--nb-accent-secondary', fallback.accentSecondary),
    accentSecondarySoft: pick('--nb-accent-secondary-soft', fallback.accentSecondarySoft),
    border: pick('--nb-border', fallback.border),
    borderStrong: pick('--nb-border-strong', fallback.borderStrong),
    axisStroke: pick('--nb-axis-stroke', fallback.axisStroke),
    gridMajor: pick('--nb-grid-major', fallback.gridMajor),
    gridMinor: pick('--nb-grid-minor', fallback.gridMinor),
  };
}

export function useCanvasPalette(theme: ThemeMode): CanvasPalette {
  return useMemo(() => readCanvasPalette(theme), [theme]);
}
