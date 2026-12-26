import { describe, expect, it } from 'vitest';
import {
  canvasToWorld,
  computeNiceTicks,
  computeWorldBounds,
  createViewport,
  resolveMargins,
  worldToCanvas,
  worldToCanvasX,
  worldToCanvasY,
} from './viewport';

describe('viewport helpers', () => {
  it('maps world coordinates to canvas pixels and inverts accurately', () => {
    const bounds = { minX: 0, maxX: 100, minY: 0, maxY: 50 };
    const vp = createViewport(800, 400, bounds, { top: 20, right: 20, bottom: 40, left: 60 }, true);

    const samplePoints = [
      { x: 0, y: 0 },
      { x: 50, y: 25 },
      { x: 100, y: 0 },
      { x: 37.5, y: 42.1 },
    ];

    for (const pt of samplePoints) {
      const screen = worldToCanvas(vp, pt.x, pt.y);
      const back = canvasToWorld(vp, screen.px, screen.py);
      expect(back.x).toBeCloseTo(pt.x, 6);
      expect(back.y).toBeCloseTo(pt.y, 6);
    }

    // World origin sits at bottom-left of plot area; increasing Y moves upward (smaller py)
    const origin = worldToCanvas(vp, 0, 0);
    const higher = worldToCanvas(vp, 0, 10);
    expect(origin.px).toBeCloseTo(vp.margins.left, 6);
    expect(origin.py).toBeCloseTo(vp.height - vp.margins.bottom, 6);
    expect(higher.py).toBeLessThan(origin.py);
  });

  it('keeps isotropic scale when preserveAspect is true', () => {
    const vp = createViewport(800, 400, { minX: 0, maxX: 100, minY: 0, maxY: 50 }, undefined, true);
    expect(vp.scaleX).toBeCloseTo(vp.scaleY, 8);
    expect(vp.plotWidth).toBeGreaterThan(0);
    expect(vp.plotHeight).toBeGreaterThan(0);
  });

  it('prevents degenerate margins and plot area on tiny canvases', () => {
    const tinyMargins = resolveMargins(40, 30, { top: 100, right: 100, bottom: 100, left: 100 });
    expect(tinyMargins.left + tinyMargins.right).toBeLessThan(40);
    expect(tinyMargins.top + tinyMargins.bottom).toBeLessThan(30);

    const tinyVp = createViewport(40, 30, { minX: 0, maxX: 0, minY: 0, maxY: 0 });
    expect(tinyVp.plotWidth).toBeGreaterThan(0);
    expect(tinyVp.plotHeight).toBeGreaterThan(0);
    expect(Number.isFinite(tinyVp.scaleX)).toBe(true);
    expect(Number.isFinite(tinyVp.scaleY)).toBe(true);
  });

  it('computes nice bounds containing all finite points and origin', () => {
    const bounds = computeWorldBounds([
      { x: 0, y: 0 },
      { x: 60, y: 18 },
      { x: Number.NaN, y: 1000 },
    ]);
    expect(bounds.minX).toBe(0);
    expect(bounds.minY).toBe(0);
    expect(bounds.maxX).toBeGreaterThan(60);
    expect(bounds.maxY).toBeGreaterThan(18);
  });

  it('generates ordered clean axis ticks within bounds', () => {
    const ticks = computeNiceTicks(0, 75, 5);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks[0]).toBe(0);
    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i]).toBeGreaterThan(ticks[i - 1]);
    }
    expect(ticks[ticks.length - 1]).toBeLessThanOrEqual(75);
  });

  it('matches worldToCanvas within floating-point tolerance via scalar worldToCanvasX/Y helpers', () => {
    const viewports = [
      createViewport(800, 400, { minX: 0, maxX: 120, minY: 0, maxY: 60 }, undefined, true),
      createViewport(
        760,
        240,
        { minX: -2.5, maxX: 2.5, minY: -12, maxY: 12 },
        { top: 28, right: 24, bottom: 34, left: 56 },
        false,
      ),
    ];

    const testPoints = [
      { x: 0, y: 0 },
      { x: -1.75, y: 8.25 },
      { x: 42.125, y: -6.5 },
      { x: 120, y: 60 },
    ];

    for (const vp of viewports) {
      for (const pt of testPoints) {
        const projected = worldToCanvas(vp, pt.x, pt.y);
        expect(worldToCanvasX(vp, pt.x)).toBeCloseTo(projected.px, 10);
        expect(worldToCanvasY(vp, pt.y)).toBeCloseTo(projected.py, 10);
      }
    }
  });
});
