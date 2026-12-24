import { describe, expect, it } from 'vitest';
import { arrange, drawRuler, lookOf } from './dots';
import { factor } from './prime';

const look = (n: bigint) => lookOf(factor(n));

describe('一個數的長相', () => {
  it('2～500 每個數都剛好 n 個點，而且點不會疊在一起', () => {
    for (let n = 2n; n <= 500n; n++) {
      const l = look(n);
      if (l.ring) continue;
      const d = arrange(l.rings);
      expect(l.each).toBe(1n);
      expect(d.points).toHaveLength(Number(n));
      if (n > 260n && n % 37n) continue;
      let near = Infinity;
      for (let i = 0; i < d.points.length; i++)
        for (let j = i + 1; j < d.points.length; j++) near = Math.min(near, Math.hypot(d.points[i][0] - d.points[j][0], d.points[i][1] - d.points[j][1]));
      expect(near).toBeGreaterThan(d.r * 2);
    }
  });
  it('質數只有一圈，合數一定分得了堆', () => {
    expect(look(97n).rings).toEqual([97]);
    expect(look(60n).rings).toEqual([3, 4, 5]);
    expect(look(6n).rings).toEqual([2, 3]);
    expect(look(1n)).toMatchObject({ rings: [], each: 1n, ring: null, nest: [] });
  });
  it('太大的收成一個點，乘回去還是原來的數', () => {
    for (const n of [2n ** 60n, 1920n * 1000n, 720720n, 2n * 1000003n, 6n * 1000003n, 1000003n, 997n]) {
      const l = look(n);
      expect(l.rings.reduce((a, b) => a * BigInt(b), 1n) * l.each).toBe(n);
      expect(arrange(l.rings).points.length).toBeLessThanOrEqual(2200);
    }
    expect(look(2n * 1000003n).ring).toBe(1000003n);
    expect(look(2n ** 67n - 1n).nest).toEqual([193707721n, 761838257287n]);
  });
  it('沒拆完的那一塊當成一個點', () => expect(lookOf(factor(12n), 10n ** 40n)).toMatchObject({ rings: [3, 4], each: 10n ** 40n, ring: null }));
  it('圖案擺在正中間', () => {
    for (const n of [3n, 5n, 12n, 30n, 360n]) {
      const { points, half } = arrange(look(n).rings);
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      expect(Math.max(...xs) + 1).toBeCloseTo(half[0], 9);
      expect(-Math.min(...ys) + 1).toBeCloseTo(half[1], 9);
    }
  });
  it('尺停在幾十位的數上也畫得完：那麼大的數加 1 還是自己，迴圈會走不出來', () => {
    const g = new Proxy({}, { get: () => () => {}, set: () => true }) as CanvasRenderingContext2D;
    const seen: string[] = [];
    const draw = (at: number) => drawRuler(g, { at, cell: 30, isPrime: () => false, clear: 60 }, 0, 900, 450, 500, (text) => void seen.push(text));
    draw(1e38);
    draw(NaN);
    expect(seen).toEqual([]);
    draw(360);
    expect(seen).toContain('365');
    expect(seen).not.toContain('360'); // 指針底下那個大字另外寫
  });
});
