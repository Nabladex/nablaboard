/**
 * Pure 2D viewport projection helpers mapping physical world coordinates (meters)
 * to Canvas pixel coordinates and vice versa.
 *
 * Zero React or DOM dependencies — safe to test directly in Node/jsdom.
 */

export interface WorldPoint {
  x: number;
  y: number;
}

export interface ScreenPoint {
  px: number;
  py: number;
}

export interface ViewportMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface Viewport {
  width: number;
  height: number;
  margins: ViewportMargins;
  plotWidth: number;
  plotHeight: number;
  bounds: ViewportBounds;
  /** Pixels per meter along X axis. */
  scaleX: number;
  /** Pixels per meter along Y axis. */
  scaleY: number;
}

export const DEFAULT_VIEWPORT_MARGINS: ViewportMargins = {
  top: 28,
  right: 28,
  bottom: 42,
  left: 52,
};

function ensurePositiveSpan(min: number, max: number, fallbackSpan = 10): [number, number] {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? max : safeMin + fallbackSpan;
  if (safeMax <= safeMin) {
    return [safeMin, safeMin + fallbackSpan];
  }
  return [safeMin, safeMax];
}

/**
 * Computes readable non-degenerate margins even for small canvas sizes.
 */
export function resolveMargins(
  width: number,
  height: number,
  overrides?: Partial<ViewportMargins>,
): ViewportMargins {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1;
  const safeH = Number.isFinite(height) && height > 0 ? height : 1;

  const raw: ViewportMargins = {
    top: Math.max(0, overrides?.top ?? DEFAULT_VIEWPORT_MARGINS.top),
    right: Math.max(0, overrides?.right ?? DEFAULT_VIEWPORT_MARGINS.right),
    bottom: Math.max(0, overrides?.bottom ?? DEFAULT_VIEWPORT_MARGINS.bottom),
    left: Math.max(0, overrides?.left ?? DEFAULT_VIEWPORT_MARGINS.left),
  };

  const maxHoriz = safeW * 0.45;
  const maxVert = safeH * 0.45;

  const left = Math.min(raw.left, maxHoriz);
  const right = Math.min(raw.right, maxHoriz);
  const top = Math.min(raw.top, maxVert);
  const bottom = Math.min(raw.bottom, maxVert);

  return { top, right, bottom, left };
}

/**
 * Computes nice world bounds containing all provided points plus (0, 0) and padding.
 */
export function computeWorldBounds(
  points: readonly WorldPoint[],
  paddingFactor = 0.12,
  minSpan = 10,
): ViewportBounds {
  let maxX = 0;
  let maxY = 0;
  let minX = 0;
  let minY = 0;

  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      continue;
    }
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const pad = Math.max(0, Number.isFinite(paddingFactor) ? paddingFactor : 0.12);
  const rawSpanX = Math.max(maxX - minX, minSpan);
  const rawSpanY = Math.max(maxY - minY, minSpan * 0.6);

  return {
    minX: minX < 0 ? minX - rawSpanX * pad : 0,
    maxX: minX + rawSpanX * (1 + pad),
    minY: minY < 0 ? minY - rawSpanY * pad : 0,
    maxY: minY + rawSpanY * (1 + pad),
  };
}

/**
 * Creates a Viewport that maps world meters <-> canvas pixels.
 * When `preserveAspect` is true, X and Y use the same scale (isotropic) so
 * angles and parabolic proportions look physically faithful.
 */
export function createViewport(
  width: number,
  height: number,
  rawBounds: ViewportBounds,
  marginOverrides?: Partial<ViewportMargins>,
  preserveAspect = true,
): Viewport {
  const safeWidth = Number.isFinite(width) && width > 1 ? width : 1;
  const safeHeight = Number.isFinite(height) && height > 1 ? height : 1;
  const margins = resolveMargins(safeWidth, safeHeight, marginOverrides);

  const plotWidth = Math.max(1, safeWidth - margins.left - margins.right);
  const plotHeight = Math.max(1, safeHeight - margins.top - margins.bottom);

  const [minX, maxX] = ensurePositiveSpan(rawBounds.minX, rawBounds.maxX, 10);
  const [minY, maxY] = ensurePositiveSpan(rawBounds.minY, rawBounds.maxY, 6);

  const spanX = maxX - minX;
  const spanY = maxY - minY;

  let scaleX = plotWidth / spanX;
  let scaleY = plotHeight / spanY;
  let finalMaxX = maxX;
  let finalMaxY = maxY;

  if (preserveAspect) {
    const uniformScale = Math.min(scaleX, scaleY);
    scaleX = uniformScale;
    scaleY = uniformScale;
    finalMaxX = minX + plotWidth / uniformScale;
    finalMaxY = minY + plotHeight / uniformScale;
  }

  return {
    width: safeWidth,
    height: safeHeight,
    margins,
    plotWidth,
    plotHeight,
    bounds: {
      minX,
      maxX: finalMaxX,
      minY,
      maxY: finalMaxY,
    },
    scaleX,
    scaleY,
  };
}

/**
 * Allocation-free scalar projection from world X (meters) to Canvas pixel X.
 */
export function worldToCanvasX(viewport: Viewport, x: number): number {
  return viewport.margins.left + (x - viewport.bounds.minX) * viewport.scaleX;
}

/**
 * Allocation-free scalar projection from world Y (meters) to Canvas pixel Y.
 * Note: Canvas Y increases downward, world Y increases upward.
 */
export function worldToCanvasY(viewport: Viewport, y: number): number {
  return viewport.height - viewport.margins.bottom - (y - viewport.bounds.minY) * viewport.scaleY;
}

/**
 * Maps physical world coordinates (x, y) in meters to Canvas pixel coordinates (px, py).
 * Note: Canvas Y increases downward, world Y increases upward.
 */
export function worldToCanvas(viewport: Viewport, x: number, y: number): ScreenPoint {
  return {
    px: worldToCanvasX(viewport, x),
    py: worldToCanvasY(viewport, y),
  };
}

/**
 * Inverse mapping from Canvas pixel coordinates (px, py) back to world coordinates (x, y).
 */
export function canvasToWorld(viewport: Viewport, px: number, py: number): WorldPoint {
  const x = viewport.bounds.minX + (px - viewport.margins.left) / viewport.scaleX;
  const y =
    viewport.bounds.minY + (viewport.height - viewport.margins.bottom - py) / viewport.scaleY;
  return { x, y };
}

/**
 * Generates clean, human-readable axis ticks using a 1-2-5 progression.
 */
export function computeNiceTicks(min: number, max: number, targetCount = 6): number[] {
  const [safeMin, safeMax] = ensurePositiveSpan(min, max, 1);
  const span = safeMax - safeMin;
  const count = Math.max(2, Math.floor(Number.isFinite(targetCount) ? targetCount : 6));
  const roughStep = span / count;

  const exponent = Math.floor(Math.log10(roughStep));
  const magnitude = 10 ** exponent;
  const normalized = roughStep / magnitude;

  let niceFraction: number;
  if (normalized <= 1) {
    niceFraction = 1;
  } else if (normalized <= 2) {
    niceFraction = 2;
  } else if (normalized <= 5) {
    niceFraction = 5;
  } else {
    niceFraction = 10;
  }

  const step = niceFraction * magnitude;
  const start = Math.ceil(safeMin / step) * step;
  const end = Math.floor(safeMax / step) * step;

  const ticks: number[] = [];
  const epsilon = step * 1e-6;
  for (let val = start; val <= end + epsilon; val += step) {
    const rounded = Math.abs(val) < epsilon ? 0 : Number(val.toPrecision(10));
    ticks.push(rounded);
    if (ticks.length > 50) {
      break;
    }
  }

  return ticks;
}
