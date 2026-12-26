import { useEffect, useMemo, useRef, useState } from 'react';
import type { OscillatorMetrics, OscillatorSample } from '../../engine/oscillator';
import type { ThemeMode } from '../../store/useAppStore';
import { computeNiceTicks, createViewport, worldToCanvas } from './viewport';

export type OscillatorViewMode = 'time' | 'phase';

export interface OscillatorCanvasProps {
  samples: readonly OscillatorSample[];
  metrics: OscillatorMetrics;
  currentTime: number;
  duration: number;
  mass: number;
  stiffness: number;
  damping: number;
  x0: number;
  v0: number;
  viewMode: OscillatorViewMode;
  theme: ThemeMode;
  showVelocityVector?: boolean;
  showEnvelope?: boolean;
  className?: string;
}

interface CanvasPalette {
  surface: string;
  surfaceMuted: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSecondary: string;
  border: string;
  borderStrong: string;
  gridMajor: string;
  gridMinor: string;
}

const FALLBACK_PALETTES: Record<ThemeMode, CanvasPalette> = {
  paper: {
    surface: '#ffffff',
    surfaceMuted: '#eef2f6',
    text: '#1e252b',
    textMuted: '#52606d',
    accent: '#1d4ed8',
    accentSecondary: '#e05246',
    border: '#d4dce4',
    borderStrong: '#b8c4d0',
    gridMajor: 'rgba(29, 78, 216, 0.14)',
    gridMinor: 'rgba(29, 78, 216, 0.06)',
  },
  chalkboard: {
    surface: '#1d2724',
    surfaceMuted: '#222f2b',
    text: '#f0ede4',
    textMuted: '#a6b0aa',
    accent: '#f2d16b',
    accentSecondary: '#7dd3d8',
    border: '#2e3d38',
    borderStrong: '#3f524c',
    gridMajor: 'rgba(240, 237, 228, 0.11)',
    gridMinor: 'rgba(240, 237, 228, 0.05)',
  },
};

function readCanvasPalette(theme: ThemeMode): CanvasPalette {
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
    accentSecondary: pick('--nb-accent-secondary', fallback.accentSecondary),
    border: pick('--nb-border', fallback.border),
    borderStrong: pick('--nb-border-strong', fallback.borderStrong),
    gridMajor: pick('--nb-grid-major', fallback.gridMajor),
    gridMinor: pick('--nb-grid-minor', fallback.gridMinor),
  };
}

/**
 * Linearly interpolates a precomputed OscillatorSample at time `t`.
 * Zero duplicated physics equations.
 */
export function interpolateOscillatorSample(
  samples: readonly OscillatorSample[],
  time: number,
): OscillatorSample | null {
  if (samples.length === 0) {
    return null;
  }
  if (samples.length === 1 || time <= samples[0].t) {
    return samples[0];
  }
  const last = samples[samples.length - 1];
  if (time >= last.t) {
    return last;
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= time) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = samples[lo];
  const b = samples[hi];
  const dt = b.t - a.t;
  const alpha = dt > 1e-12 ? (time - a.t) / dt : 0;

  return {
    t: time,
    x: a.x + alpha * (b.x - a.x),
    v: a.v + alpha * (b.v - a.v),
    a: a.a + alpha * (b.a - a.a),
    kineticEnergy: a.kineticEnergy + alpha * (b.kineticEnergy - a.kineticEnergy),
    potentialEnergy: a.potentialEnergy + alpha * (b.potentialEnergy - a.potentialEnergy),
    totalEnergy: a.totalEnergy + alpha * (b.totalEnergy - a.totalEnergy),
    dissipatedEnergy: a.dissipatedEnergy + alpha * (b.dissipatedEnergy - a.dissipatedEnergy),
  };
}

function formatTickLabel(value: number): string {
  if (Math.abs(value) < 1e-9) {
    return '0';
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(Math.abs(value) < 10 ? 1 : 0);
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 2,
  label?: string,
  labelOffsetY = -10,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length < 5) {
    return;
  }

  const headLength = Math.min(9, Math.max(5, length * 0.25));
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle - Math.PI / 6),
    y2 - headLength * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    x2 - headLength * Math.cos(angle + Math.PI / 6),
    y2 - headLength * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();

  if (label) {
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = dx >= 0 ? 'left' : 'right';
    ctx.fillText(label, x2 + (dx >= 0 ? 5 : -5), y2 + labelOffsetY);
  }

  ctx.restore();
}

function drawSpring(
  ctx: CanvasRenderingContext2D,
  startX: number,
  endX: number,
  y: number,
  coils: number,
  amplitude: number,
  color: string,
) {
  const totalLen = endX - startX;
  const lead = Math.min(18, Math.max(8, totalLen * 0.08));
  const innerStart = startX + lead;
  const innerEnd = endX - lead;
  const innerLen = Math.max(4, innerEnd - innerStart);
  const segments = coils * 2;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.25;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(innerStart, y);

  for (let i = 0; i < segments; i++) {
    const px = innerStart + ((i + 0.5) / segments) * innerLen;
    const py = y + (i % 2 === 0 ? -amplitude : amplitude);
    ctx.lineTo(px, py);
  }

  ctx.lineTo(innerEnd, y);
  ctx.lineTo(endX, y);
  ctx.stroke();
  ctx.restore();
}

function drawDamper(
  ctx: CanvasRenderingContext2D,
  startX: number,
  endX: number,
  y: number,
  color: string,
) {
  const totalLen = Math.max(30, endX - startX);
  const housingStart = startX + totalLen * 0.34;
  const housingEnd = startX + totalLen * 0.66;
  const housingHalfH = 9;
  const pistonX = Math.max(housingStart + 4, Math.min(housingEnd - 4, (startX + endX) * 0.5));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Left rod into cylinder housing
  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(housingStart, y);
  // Open cylinder housing (top, bottom, left cap)
  ctx.moveTo(housingEnd, y - housingHalfH);
  ctx.lineTo(housingStart, y - housingHalfH);
  ctx.lineTo(housingStart, y + housingHalfH);
  ctx.lineTo(housingEnd, y + housingHalfH);
  ctx.stroke();

  // Piston head and right rod
  ctx.beginPath();
  ctx.moveTo(pistonX, y - (housingHalfH - 3));
  ctx.lineTo(pistonX, y + (housingHalfH - 3));
  ctx.moveTo(pistonX, y);
  ctx.lineTo(endX, y);
  ctx.stroke();

  ctx.restore();
}

function drawSpringMassStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  stageHeight: number,
  sample: OscillatorSample | null,
  metrics: OscillatorMetrics,
  mass: number,
  stiffness: number,
  damping: number,
  showVelocityVector: boolean,
  palette: CanvasPalette,
) {
  const wallX = 48;
  const rightPadding = 44;
  const blockW = Math.min(72, Math.max(52, width * 0.095));
  const blockH = Math.min(54, Math.max(40, stageHeight * 0.34));
  const centerY = stageHeight * 0.52;
  const floorY = centerY + blockH / 2 + 2;

  const usableRight = width - rightPadding - blockW / 2;
  const equilibriumX = wallX + (usableRight - wallX) * 0.52;
  const maxTravelPx = Math.max(
    40,
    Math.min(equilibriumX - wallX - blockW / 2 - 42, usableRight - equilibriumX),
  );
  const xScale = Math.max(metrics.maxDisplacement, 0.5);
  const xVal = sample ? sample.x : 0;
  const vVal = sample ? sample.v : 0;
  const massCenterX = equilibriumX + (xVal / xScale) * maxTravelPx;
  const massLeftX = massCenterX - blockW / 2;

  // Stage label
  ctx.save();
  ctx.fillStyle = palette.textMuted;
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('SISTEMA MASSA-MOLLA-SMORZATORE', 16, 12);
  ctx.restore();

  // Floor line
  ctx.save();
  ctx.strokeStyle = palette.borderStrong;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(wallX - 10, floorY);
  ctx.lineTo(width - 20, floorY);
  ctx.stroke();
  ctx.restore();

  // Fixed wall with diagonal hatching
  const wallTop = centerY - blockH * 0.85;
  const wallBottom = floorY;
  ctx.save();
  ctx.strokeStyle = palette.textMuted;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(wallX, wallTop);
  ctx.lineTo(wallX, wallBottom);
  ctx.stroke();

  ctx.strokeStyle = palette.borderStrong;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (let hy = wallTop + 6; hy <= wallBottom; hy += 9) {
    ctx.moveTo(wallX, hy - 6);
    ctx.lineTo(wallX - 10, hy);
  }
  ctx.stroke();
  ctx.restore();

  // Dashed equilibrium line x = 0
  ctx.save();
  ctx.strokeStyle = palette.textMuted;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 4]);
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.moveTo(equilibriumX, wallTop - 4);
  ctx.lineTo(equilibriumX, floorY + 12);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.textMuted;
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('x = 0', equilibriumX, floorY + 14);
  ctx.restore();

  // Spring (and optional parallel damper when c > 0)
  const hasDamper = damping > 0;
  const springY = hasDamper ? centerY - 12 : centerY;
  drawSpring(ctx, wallX, massLeftX, springY, 8, hasDamper ? 9 : 11, palette.accent);

  if (hasDamper) {
    const damperY = centerY + 13;
    drawDamper(ctx, wallX, massLeftX, damperY, palette.accentSecondary);
  }

  // Mass block
  const blockTop = centerY - blockH / 2;
  ctx.save();
  ctx.fillStyle = palette.surfaceMuted;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(massLeftX, blockTop, blockW, blockH, 8);
  } else {
    ctx.rect(massLeftX, blockTop, blockW, blockH);
  }
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.text;
  ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`m`, massCenterX, centerY - 6);
  ctx.fillStyle = palette.textMuted;
  ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`${mass.toFixed(1)} kg`, massCenterX, centerY + 10);
  ctx.restore();

  // Optional velocity vector v and elastic restoring force arrow F_e
  if (showVelocityVector && sample) {
    const maxV = Math.max(metrics.maxSpeed, 0.5);
    const vLen = (vVal / maxV) * 62;
    if (Math.abs(vLen) >= 5) {
      drawArrow(
        ctx,
        massCenterX,
        blockTop - 12,
        massCenterX + vLen,
        blockTop - 12,
        palette.accentSecondary,
        2.25,
        'v',
        -10,
      );
    }

    const elasticForce = -stiffness * xVal;
    const maxForce = Math.max(stiffness * xScale, 1);
    const fLen = (elasticForce / maxForce) * 52;
    if (Math.abs(fLen) >= 5) {
      drawArrow(
        ctx,
        massCenterX,
        floorY + 26,
        massCenterX + fLen,
        floorY + 26,
        palette.accent,
        2,
        'Fₑ',
        0,
      );
    }
  }

  // Divider line separating upper stage and lower plot
  ctx.save();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(16, stageHeight);
  ctx.lineTo(width - 16, stageHeight);
  ctx.stroke();
  ctx.restore();
}

function drawTimePlot(
  ctx: CanvasRenderingContext2D,
  width: number,
  topOffset: number,
  plotHeight: number,
  samples: readonly OscillatorSample[],
  currentSample: OscillatorSample | null,
  metrics: OscillatorMetrics,
  duration: number,
  x0: number,
  v0: number,
  showEnvelope: boolean,
  palette: CanvasPalette,
) {
  const maxXAbs = Math.max(metrics.maxDisplacement * 1.15, 0.5);
  const margins = { top: 28, right: 24, bottom: 34, left: 52 };
  const viewport = createViewport(
    width,
    plotHeight,
    {
      minX: 0,
      maxX: Math.max(duration, 1),
      minY: -maxXAbs,
      maxY: maxXAbs,
    },
    margins,
    false,
  );

  ctx.save();
  ctx.translate(0, topOffset);

  const axisLeft = margins.left;
  const axisRight = width - margins.right;
  const axisTop = margins.top;
  const axisBottom = plotHeight - margins.bottom;

  const tTicks = computeNiceTicks(0, Math.max(duration, 1), 6);
  const xTicks = computeNiceTicks(-maxXAbs, maxXAbs, 5);

  // Title
  ctx.fillStyle = palette.textMuted;
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('SPOSTAMENTO x(t)', 16, 10);

  // Grid
  ctx.strokeStyle = palette.gridMajor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const tt of tTicks) {
    const { px } = worldToCanvas(viewport, tt, 0);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.moveTo(px, axisTop);
    ctx.lineTo(px, axisBottom);
  }
  for (const xx of xTicks) {
    const { py } = worldToCanvas(viewport, 0, xx);
    if (py < axisTop - 1 || py > axisBottom + 1) continue;
    ctx.moveTo(axisLeft, py);
    ctx.lineTo(axisRight, py);
  }
  ctx.stroke();

  // Axes
  const origin = worldToCanvas(viewport, 0, 0);
  ctx.strokeStyle = palette.textMuted;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(axisLeft, origin.py);
  ctx.lineTo(axisRight, origin.py);
  ctx.moveTo(axisLeft, axisTop);
  ctx.lineTo(axisLeft, axisBottom);
  ctx.stroke();

  // Ticks
  ctx.fillStyle = palette.textMuted;
  ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tt of tTicks) {
    const { px } = worldToCanvas(viewport, tt, 0);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.fillText(formatTickLabel(tt), px, axisBottom + 6);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const xx of xTicks) {
    const { py } = worldToCanvas(viewport, 0, xx);
    if (py < axisTop - 1 || py > axisBottom + 1) continue;
    ctx.fillText(formatTickLabel(xx), axisLeft - 8, py);
  }

  // Axis labels
  ctx.fillStyle = palette.text;
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('t (s)', axisRight, plotHeight - 4);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('x (m)', axisLeft + 6, axisTop + 2);

  // Optional exponential decay envelope for underdamped regime
  if (showEnvelope && metrics.regime === 'underdamped' && metrics.dampedOmega !== null) {
    const gamma = metrics.dampingRatio * metrics.naturalOmega;
    const amp = Math.hypot(x0, (v0 + gamma * x0) / metrics.dampedOmega);
    if (amp > 1e-4) {
      ctx.save();
      ctx.strokeStyle = palette.accentSecondary;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.72;
      ctx.setLineDash([6, 5]);

      for (const sign of [1, -1]) {
        ctx.beginPath();
        const steps = 80;
        for (let i = 0; i <= steps; i++) {
          const t = (i / steps) * duration;
          const env = sign * amp * Math.exp(-gamma * t);
          const { px, py } = worldToCanvas(viewport, t, env);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Full x(t) curve
  if (samples.length > 1) {
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    samples.forEach((pt, index) => {
      const { px, py } = worldToCanvas(viewport, pt.t, pt.x);
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Vertical cursor and current point
  if (currentSample) {
    const cursor = worldToCanvas(viewport, currentSample.t, currentSample.x);

    ctx.save();
    ctx.strokeStyle = palette.accentSecondary;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cursor.px, axisTop);
    ctx.lineTo(cursor.px, axisBottom);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = palette.accentSecondary;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(cursor.px, cursor.py, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.accentSecondary;
    ctx.strokeStyle = palette.surface;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cursor.px, cursor.py, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawPhasePortrait(
  ctx: CanvasRenderingContext2D,
  width: number,
  topOffset: number,
  plotHeight: number,
  samples: readonly OscillatorSample[],
  currentSample: OscillatorSample | null,
  metrics: OscillatorMetrics,
  palette: CanvasPalette,
) {
  const maxXAbs = Math.max(metrics.maxDisplacement * 1.18, 0.5);
  const maxVAbs = Math.max(metrics.maxSpeed * 1.18, 0.5);
  const margins = { top: 28, right: 24, bottom: 34, left: 56 };
  const viewport = createViewport(
    width,
    plotHeight,
    {
      minX: -maxXAbs,
      maxX: maxXAbs,
      minY: -maxVAbs,
      maxY: maxVAbs,
    },
    margins,
    false,
  );

  ctx.save();
  ctx.translate(0, topOffset);

  const axisLeft = margins.left;
  const axisRight = width - margins.right;
  const axisTop = margins.top;
  const axisBottom = plotHeight - margins.bottom;

  const xTicks = computeNiceTicks(-maxXAbs, maxXAbs, 6);
  const vTicks = computeNiceTicks(-maxVAbs, maxVAbs, 5);

  ctx.fillStyle = palette.textMuted;
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('RITRATTO DI FASE (v vs x)', 16, 10);

  // Grid
  ctx.strokeStyle = palette.gridMajor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const xx of xTicks) {
    const { px } = worldToCanvas(viewport, xx, 0);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.moveTo(px, axisTop);
    ctx.lineTo(px, axisBottom);
  }
  for (const vv of vTicks) {
    const { py } = worldToCanvas(viewport, 0, vv);
    if (py < axisTop - 1 || py > axisBottom + 1) continue;
    ctx.moveTo(axisLeft, py);
    ctx.lineTo(axisRight, py);
  }
  ctx.stroke();

  // Crosshair axes through (0, 0)
  const origin = worldToCanvas(viewport, 0, 0);
  ctx.strokeStyle = palette.textMuted;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(axisLeft, origin.py);
  ctx.lineTo(axisRight, origin.py);
  ctx.moveTo(origin.px, axisTop);
  ctx.lineTo(origin.px, axisBottom);
  ctx.stroke();

  // Ticks
  ctx.fillStyle = palette.textMuted;
  ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const xx of xTicks) {
    const { px } = worldToCanvas(viewport, xx, 0);
    if (px < axisLeft - 1 || px > axisRight + 1) continue;
    ctx.fillText(formatTickLabel(xx), px, axisBottom + 6);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const vv of vTicks) {
    const { py } = worldToCanvas(viewport, 0, vv);
    if (py < axisTop - 1 || py > axisBottom + 1) continue;
    ctx.fillText(formatTickLabel(vv), axisLeft - 8, py);
  }

  // Axis labels
  ctx.fillStyle = palette.text;
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('x (m)', axisRight, plotHeight - 4);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('v (m/s)', origin.px + 6, axisTop + 2);

  // Full faint trajectory
  if (samples.length > 1) {
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 2;
    ctx.beginPath();
    samples.forEach((pt, index) => {
      const { px, py } = worldToCanvas(viewport, pt.x, pt.v);
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Highlighted trajectory up to currentTime
  if (currentSample && samples.length > 1) {
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < samples.length; i++) {
      const pt = samples[i];
      if (pt.t > currentSample.t) break;
      const { px, py } = worldToCanvas(viewport, pt.x, pt.v);
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    const curPt = worldToCanvas(viewport, currentSample.x, currentSample.v);
    if (started) {
      ctx.lineTo(curPt.px, curPt.py);
    }
    ctx.stroke();
    ctx.restore();

    // Moving point
    ctx.save();
    ctx.fillStyle = palette.accentSecondary;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(curPt.px, curPt.py, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.accentSecondary;
    ctx.strokeStyle = palette.surface;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(curPt.px, curPt.py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export function OscillatorCanvas({
  samples,
  metrics,
  currentTime,
  duration,
  mass,
  stiffness,
  damping,
  x0,
  v0,
  viewMode,
  theme,
  showVelocityVector = true,
  showEnvelope = true,
  className = '',
}: OscillatorCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 760, height: 420 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const updateSize = (w: number, h: number) => {
      if (w > 0 && h > 0) {
        setSize((prev) =>
          Math.abs(prev.width - w) > 1 || Math.abs(prev.height - h) > 1
            ? { width: Math.round(w), height: Math.round(h) }
            : prev,
        );
      }
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width || el.clientWidth, rect.height || el.clientHeight);

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const currentSample = useMemo(
    () => interpolateOscillatorSample(samples, currentTime),
    [samples, currentTime],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const renderFrame = () => {
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        return;
      }
      if (!ctx) {
        return;
      }

      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const targetW = Math.max(1, Math.round(size.width * dpr));
      const targetH = Math.max(1, Math.round(size.height * dpr));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);

      const palette = readCanvasPalette(theme);
      const stageHeight = Math.round(Math.max(130, Math.min(185, size.height * 0.4)));
      const plotHeight = Math.max(140, size.height - stageHeight);

      drawSpringMassStage(
        ctx,
        size.width,
        stageHeight,
        currentSample,
        metrics,
        mass,
        stiffness,
        damping,
        showVelocityVector,
        palette,
      );

      if (viewMode === 'time') {
        drawTimePlot(
          ctx,
          size.width,
          stageHeight,
          plotHeight,
          samples,
          currentSample,
          metrics,
          duration,
          x0,
          v0,
          showEnvelope,
          palette,
        );
      } else {
        drawPhasePortrait(
          ctx,
          size.width,
          stageHeight,
          plotHeight,
          samples,
          currentSample,
          metrics,
          palette,
        );
      }
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      const rafId = window.requestAnimationFrame(renderFrame);
      return () => window.cancelAnimationFrame(rafId);
    }

    renderFrame();
    return undefined;
  }, [
    size,
    samples,
    currentSample,
    metrics,
    duration,
    mass,
    stiffness,
    damping,
    x0,
    v0,
    viewMode,
    theme,
    showVelocityVector,
    showEnvelope,
  ]);

  const ariaLabel =
    viewMode === 'time'
      ? 'Animazione massa-molla e grafico dello spostamento x(t) dell’oscillatore armonico smorzato'
      : 'Animazione massa-molla e ritratto di fase v vs x dell’oscillatore armonico smorzato';

  return (
    <div
      ref={containerRef}
      className={`nb-theme-transition relative min-h-[380px] w-full flex-1 overflow-hidden rounded-2xl border ${className}`}
      style={{
        backgroundColor: 'var(--nb-surface)',
        borderColor: 'var(--nb-border)',
        boxShadow: 'var(--nb-shadow)',
      }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ariaLabel}
        className="block h-full w-full"
      />
      {currentSample ? (
        <div
          className="pointer-events-none absolute top-3 right-3 flex flex-wrap items-center gap-3 rounded-lg border px-2.5 py-1 font-mono text-[10px]"
          style={{
            backgroundColor: 'var(--nb-surface-muted)',
            borderColor: 'var(--nb-border)',
            color: 'var(--nb-text-muted)',
          }}
        >
          <span>
            t = <strong style={{ color: 'var(--nb-text)' }}>{currentSample.t.toFixed(2)} s</strong>
          </span>
          <span>
            x = <strong style={{ color: 'var(--nb-accent)' }}>{currentSample.x.toFixed(2)} m</strong>
          </span>
          <span>
            v ={' '}
            <strong style={{ color: 'var(--nb-accent-secondary)' }}>
              {currentSample.v.toFixed(2)} m/s
            </strong>
          </span>
        </div>
      ) : null}
    </div>
  );
}
