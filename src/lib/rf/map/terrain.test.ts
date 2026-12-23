import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decodeHeights, encodeHeights } from './codec';
import { contours } from './contour';
import { elevation } from './elevation';
import { heightOf, mountainNear, PEAKS, PLACES, ROUTE, type PlaceId } from './places';
import { GRID, gridRef, heightAt, heights, inside, WORLD } from './terrain';
import { trail } from './basemap';

describe('高度圖', () => {
  it('永遠是同一座山：README 和六課的數字都靠它', () => {
    const rounded = Int16Array.from(heights, Math.round);
    expect(createHash('sha1').update(new Uint8Array(rounded.buffer)).digest('hex')).toMatchInlineSnapshot(`"df35fd4cb2823a125e890ddf17ee1f71731ce232"`);
  });

  it('大小和範圍合理', () => {
    expect(heights.length).toBe(GRID.nx * GRID.ny);
    expect((GRID.nx - 1) * GRID.step).toBeCloseTo(WORLD.width);
    expect((GRID.ny - 1) * GRID.step).toBeCloseTo(WORLD.height);
    const [lo, hi] = heights.reduce(([a, b], h) => [Math.min(a, h), Math.max(b, h)], [Infinity, -Infinity]);
    expect(lo).toBeGreaterThan(600);
    expect(hi).toBeLessThan(3000);
  });

  it('壓縮再解開，一公尺都沒少', () => {
    const nx = 40;
    const rough = Int16Array.from({ length: nx * 30 }, (_, i) => 1800 + 300 * Math.sin(i / 9) + 90 * Math.cos(((i / nx) | 0) / 3));
    expect([...decodeHeights(encodeHeights(rough, nx, 30), nx, 30)]).toEqual([...rough]);
  });

  it('heightAt 在格點上就是格點的值，中間是內插，圖外面不會壞', () => {
    expect(heightAt(100 * GRID.step, 60 * GRID.step)).toBeCloseTo(heights[60 * GRID.nx + 100], 3);
    const mid = (heights[60 * GRID.nx + 100] + heights[60 * GRID.nx + 101]) / 2;
    expect(heightAt(100.5 * GRID.step, 60 * GRID.step)).toBeCloseTo(mid, 3);
    expect(Number.isFinite(heightAt(-5, 99))).toBe(true);
    expect(inside({ x: -0.1, y: 1 })).toBe(false);
  });

  it('等高線上的點，高度就是那條線的高度', () => {
    const lines = contours(100);
    expect(lines.length).toBeGreaterThan(20);
    for (const { level, points } of lines.slice(0, 60)) {
      for (let i = 0; i < points.length; i += 40) expect(Math.abs(heightAt(points[i], points[i + 1]) - level)).toBeLessThan(3);
    }
  });
});

describe('地名', () => {
  it('每座山頭都是附近最高的地方', () => {
    for (const id of PEAKS) {
      const top = heightAt(PLACES[id].x, PLACES[id].y);
      for (let a = 0; a < 16; a++) {
        for (const r of [0.08, 0.16]) {
          const around = heightAt(PLACES[id].x + Math.cos((a * Math.PI) / 8) * r, PLACES[id].y + Math.sin((a * Math.PI) / 8) * r);
          expect(around, PLACES[id].name).toBeLessThanOrEqual(top + 6);
        }
      }
    }
  });

  it('路線一路往下', () => {
    const h = ROUTE.map((id) => heightOf(id));
    for (let i = 1; i < h.length; i++) expect(h[i]).toBeLessThan(h[i - 1]);
    expect(h).toEqual([2796, 2612, 2306, 1608, 1228, 1085]);
  });

  it('都在圖上，方格座標看得懂', () => {
    for (const id of Object.keys(PLACES) as PlaceId[]) expect(inside(PLACES[id]), id).toBe(true);
    expect(gridRef({ x: 0.5, y: 0.5 })).not.toBe(gridRef({ x: 1.5, y: 0.5 }));
    expect(mountainNear(PLACES.blocker)?.name).toBe('擋路尖');
    expect(mountainNear({ x: 1, y: 7 })).toBeUndefined();
  });

  it('山徑一段接一段，經過六個點', () => {
    expect(trail).toHaveLength(5);
    trail.forEach((leg, i) => {
      const [from, to] = [PLACES[ROUTE[i]], PLACES[ROUTE[i + 1]]];
      expect(Math.hypot(leg[0][0] - from.x, leg[0][1] - from.y)).toBeLessThan(0.05);
      expect(Math.hypot(leg[leg.length - 1][0] - to.x, leg[leg.length - 1][1] - to.y)).toBeLessThan(0.05);
    });
  });

  it('步程表的里程和時數', () => {
    const e = elevation();
    expect(e.stations.map((s) => s.place)).toEqual([...ROUTE]);
    expect(e.km).toBeCloseTo(8.9, 1);
    expect(e.stations.reduce((sum, s) => sum + s.hours, 0)).toBeGreaterThan(2.5);
    expect(e.stations.reduce((sum, s) => sum + s.hours, 0)).toBeLessThan(3.5);
  });
});
