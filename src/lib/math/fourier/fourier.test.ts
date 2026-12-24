import { describe, expect, it } from 'vitest';
import type { Pt } from '../paper/pen';
import { chainOf, dft, needed, same, tipOf, Trace } from './circles';
import { lengthOf, loopOf, runs } from './path';

const TAU = 2 * Math.PI;
const ring = (rx: number, ry: number, n = 200, wobble = 0, gap = 0): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * (TAU - gap);
    // 手抖：低頻的歪，加上一點點高頻
    const k = 1 + wobble * (0.6 * Math.sin(2 * t + 1) + 0.5 * Math.sin(3 * t + 2) + 0.25 * Math.sin(7 * t));
    return [Math.cos(t) * rx * k + 2, Math.sin(t) * ry * k - 1];
  });
const star: Pt[] = Array.from({ length: 11 }, (_, i) => {
  const t = Math.PI / 2 + (i / 10) * TAU;
  const r = i % 2 ? 1.9 : 5;
  return [Math.cos(t) * r, Math.sin(t) * r];
});
const squiggle: Pt[] = Array.from({ length: 300 }, (_, i) => [-6 + i / 25, 2 * Math.sin(i / 9) + Math.sin(i / 31)]);

describe('筆畫 → 一圈路', () => {
  it('等速：每一步一樣長，不管手畫得多快多慢', () => {
    const lazy = Array.from({ length: 400 }, (_, i): Pt => {
      const t = TAU * (i / 399) ** 3; // 開頭超慢、後面超快
      return [Math.cos(t) * 4, Math.sin(t) * 4];
    });
    const { points } = loopOf([lazy]);
    const steps = points.map((p, i) => Math.hypot(p[0] - points[(i + 1) % points.length][0], p[1] - points[(i + 1) % points.length][1]));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
  });

  it('頭尾快碰到就接起來，不抬筆', () => {
    const { down } = loopOf([ring(4, 4, 200, 0, 0.12)]);
    expect(down.every(Boolean)).toBe(true);
  });

  it('頭尾離很遠就抬筆飛回去，筆跡不會多一條線', () => {
    const { points, down } = loopOf([squiggle]);
    const [run] = runs(down);
    expect(runs(down)).toHaveLength(1);
    expect(lengthOf(points.slice(run[0], run[1] + 1))).toBeCloseTo(lengthOf(squiggle), -0.5);
    expect(down.filter((d) => !d).length).toBeGreaterThan(50);
  });

  it('好幾筆：幾筆就有幾段沾墨', () => {
    const strokes: Pt[][] = [[[0, 5], [4, 5]], [[2, 7], [2, 0]], [[0, 3], [4, 3], [4, 0]]];
    expect(runs(loopOf(strokes).down)).toHaveLength(3);
  });
});

describe('一串圓', () => {
  const chain = chainOf(loopOf([star]));

  it('用全部的圓，每一個取樣點都回得去', () => {
    const { points } = loopOf([squiggle], 256);
    const { center, circles } = dft(points);
    const whole = { center, circles } as never;
    for (let n = 0; n < 256; n += 17) {
      const [x, y] = tipOf(whole, circles.length, n / 256);
      expect(Math.hypot(x - points[n][0], y - points[n][1])).toBeLessThan(1e-9);
    }
  });

  it('取樣點之間也不亂甩（舊版的錯：高頻沒換成負頻率）', () => {
    const { points } = chain.loop;
    for (let n = 0; n < points.length; n += 13) {
      const [x, y] = tipOf(chain, chain.circles.length, (n + 0.5) / points.length);
      const next = points[(n + 1) % points.length];
      expect(Math.hypot(x - (points[n][0] + next[0]) / 2, y - (points[n][1] + next[1]) / 2)).toBeLessThan(0.05);
    }
  });

  it('每多一個圓，歪掉的只會變少（整條路，含抬筆）', () => {
    const loop = loopOf([squiggle]);
    const whole = chainOf({ ...loop, down: loop.down.map(() => true) });
    whole.wrong.forEach((w, k) => k && expect(w).toBeLessThanOrEqual(whole.wrong[k - 1] + 1e-12));
    // 帕塞瓦爾：剩下的誤差平方 = 沒用到的圓的半徑平方和
    const rest = dft(loop.points).circles.slice(10).reduce((s, c) => s + c.r ** 2, 0);
    expect(whole.wrong[10] ** 2).toBeCloseTo(rest, 9);
  });

  it('Trace 來回加減之後，和一個一個接起來算的一樣', () => {
    const trace = new Trace(chain);
    for (const k of [3, 20.5, 7, 1.25, 60, 12.5]) trace.to(k);
    for (let n = 0; n < 1024; n += 101) {
      const [x, y] = tipOf(chain, 12.5, n / 1024);
      expect(trace.points[n][0]).toBeCloseTo(x, 9);
      expect(trace.points[n][1]).toBeCloseTo(y, 9);
    }
  });
});

describe('要幾個圓才夠像', () => {
  it('手畫的圓 1 個就夠，畫得太歪就不行', () => {
    expect(needed(chainOf(loopOf([ring(4, 4, 200, 0.03, 0.08)])))).toBe(1);
    expect(needed(chainOf(loopOf([ring(4, 4, 200, 0.2)])))).toBeGreaterThan(1);
  });

  it('手畫的橢圓剛好 2 個：一個正轉、一個倒轉', () => {
    for (const ratio of [0.65, 0.72, 0.8]) {
      const chain = chainOf(loopOf([ring(5, 5 * ratio, 200, 0.03)]));
      expect(needed(chain), `長短比 ${ratio}`).toBe(2);
      expect(chain.circles.slice(0, 2).map((c) => c.f).sort()).toEqual([-1, 1]);
    }
  });

  it('一排密密的尖角，30 個圓都不夠；全部用上就看不出差別', () => {
    const teeth = Array.from({ length: 34 }, (_, i): Pt => [-6 + i * 0.38, i % 2 ? 3 : -3]);
    expect(needed(chainOf(loopOf([teeth])))).toBeGreaterThan(30);
    const chain = chainOf(loopOf([star]));
    expect(needed(chain)).toBeLessThan(6);
    expect(same(chain)).toBeGreaterThan(12);
    expect(chain.worst[same(chain)]).toBeLessThanOrEqual(0.09);
  });
});
