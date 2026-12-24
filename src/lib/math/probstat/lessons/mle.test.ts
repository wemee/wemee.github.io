import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { best, fit, height, lineLogLike, logLike, mean, median, miss, peak, squares, totalCost, versus, widthOf, type Dot, type Roof } from './mle';

const FEET = [3.1, 4.4, 5, 5.6, 6.3, 7.4, 8.9];
const ROOFS: Roof[] = ['round', 'sharp'];
const rng = createRng(4);
/** 腳印隨便撒，單數個，中位數才只有一個 */
const beds = [FEET, ...Array.from({ length: 12 }, () => Array.from({ length: 7 }, () => rng.range(0.35, 11.1)))];

describe('帳篷', () => {
  it('不管多寬，底下的面積都是 1', () => {
    for (const roof of ROOFS) for (const width of [0.6, 1.8, 3]) {
      let area = 0;
      for (let x = -60; x < 60; x += 0.01) area += height(roof, x, { at: 5, width }) * 0.01;
      expect(area).toBeCloseTo(1, 3);
    }
  });

  it('頂多高和多寬可以互相換算，頂就是最高的地方', () => {
    for (const roof of ROOFS) for (const width of [0.6, 1.8, 3]) {
      expect(widthOf(roof, peak(roof, width))).toBeCloseTo(width, 12);
      expect(height(roof, 5, { at: 5, width })).toBeCloseTo(peak(roof, width), 12);
    }
  });

  it('對數概似就是每根棍子的高度取對數加起來', () => {
    for (const roof of ROOFS) for (const xs of beds) for (const at of [2, 5.5]) for (const width of [0.8, 2.4]) {
      const slow = xs.reduce((s, x) => s + Math.log(height(roof, x, { at, width })), 0);
      expect(logLike(roof, xs, { at, width })).toBeCloseTo(slow, 8);
    }
  });

  it('公式給的最好帳篷，贏過整片天空每一個點', () => {
    for (const roof of ROOFS) for (const xs of beds) {
      const top = logLike(roof, xs, best(roof, xs));
      for (let at = 0; at <= 12; at += 0.1) for (let width = 0.2; width < 6; width += 0.1) expect(logLike(roof, xs, { at, width })).toBeLessThanOrEqual(top + 1e-9);
    }
  });

  it('圓頂是平均、尖頂是中位數；最好的寬度就是平均那一塊正方形的邊長', () => {
    for (const xs of beds) {
      const round = best('round', xs);
      expect(round.at).toBeCloseTo(mean(xs), 12);
      expect(round.width ** 2).toBeCloseTo(totalCost('round', xs, round.at) / xs.length, 12);
      expect(best('sharp', xs).at).toBe(median(xs));
    }
  });

  it('柱子插在平均時紅色最少，偏掉 d 步就多 n·d²', () => {
    for (const xs of beds) for (const d of [-2, 0.3, 1.5]) {
      const at = mean(xs);
      expect(totalCost('round', xs, at + d)).toBeCloseTo(totalCost('round', xs, at) + xs.length * d * d, 8);
    }
  });

  it('跟最好的比，永遠在 0 到 100% 之間', () => {
    for (const roof of ROOFS) for (const xs of beds) {
      expect(versus(roof, xs, best(roof, xs))).toBe(1);
      for (const at of [0.35, 4, 11.1]) for (const width of [0.8, 2, 5]) {
        const v = versus(roof, xs, { at, width });
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('三題都做得到：拖一個腳印能把圓頂拐走一步，尖頂拖同樣遠一步都不搬', () => {
    const drag = (i: number, to: number) => FEET.map((x, j) => (j === i ? to : x));
    expect(best('round', drag(0, 10.2)).at - best('round', FEET).at).toBeGreaterThan(1);
    expect(best('round', drag(6, 1.8)).at - best('round', FEET).at).toBeLessThan(-1);
    // 最右邊的還在右邊，三步以上放得下
    expect(best('sharp', drag(0, 0.35)).at).toBe(best('sharp', FEET).at);
    expect(best('sharp', drag(5, 11)).at).toBe(best('sharp', FEET).at);
    // 拖過正中間那個人，才會動
    expect(best('sharp', drag(0, 11)).at).not.toBe(best('sharp', FEET).at);
  });

  it('七個腳印量出來的平均面積會偏小，平均起來是真的七分之六', () => {
    const r = createRng(11);
    let sum = 0;
    const runs = 20000;
    for (let i = 0; i < runs; i++) sum += best('round', Array.from({ length: 7 }, () => r.gauss(5, 2))).width ** 2;
    expect(sum / runs / 4).toBeCloseTo(6 / 7, 1);
  });
});

describe('一條線', () => {
  const days: Dot[] = [[1, 1.7], [2.25, 3.1], [3.5, 2.35], [4.75, 4.1], [6, 3.5], [7.25, 5.75], [8.5, 5.05], [9.75, 6.6]];

  it('公式算的線，往哪邊挪紅色都變多', () => {
    const line = fit(days);
    const least = squares(days, line);
    for (const da of [-0.5, -0.01, 0, 0.01, 0.5]) for (const db of [-0.2, -0.01, 0, 0.01, 0.2]) expect(squares(days, { a: line.a + da, b: line.b + db })).toBeGreaterThanOrEqual(least);
  });

  it('一定穿過平均的那一點，上下的誤差剛好抵銷', () => {
    const line = fit(days);
    expect(miss([mean(days.map((d) => d[0])), mean(days.map((d) => d[1]))], line)).toBeCloseTo(0, 12);
    expect(days.reduce((s, d) => s + miss(d, line), 0)).toBeCloseTo(0, 12);
  });

  it('帳篷多寬都一樣：最不意外的線，就是紅色最少的線', () => {
    const line = fit(days);
    for (const width of [0.3, 1, 4]) for (const [da, db] of [[0.2, 0], [0, 0.1], [-0.4, 0.05]]) {
      const other = { a: line.a + da, b: line.b + db };
      expect(lineLogLike(days, other, width)).toBeLessThan(lineLogLike(days, line, width));
    }
  });
});
