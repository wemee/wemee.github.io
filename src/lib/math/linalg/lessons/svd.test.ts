import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { CLOCKS } from './eigen';
import { cost, crossed, GRID, lay, stack, steps, svd, twins, walk, type Layers } from './svd';

const rng = createRng(7);
const random = (rows: number, cols: number) => Float64Array.from({ length: rows * cols }, () => rng.range(-1, 1));
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.sqrt(Array.from(a).reduce((n, x, i) => n + (x - b[i]) ** 2, 0));
const dot = (a: Float64Array, b: Float64Array) => a.reduce((n, x, i) => n + x * b[i], 0);

/** 三件事都要成立：疊回去一樣、兩兩垂直而且長度 1、由大到小 */
function sound(a: ArrayLike<number>, l: Layers) {
  expect(gap(stack(l, l.s.length), a)).toBeLessThan(1e-11 * Math.max(1, l.s[0] ?? 0));
  for (const side of [l.u, l.v]) side.forEach((x, i) => side.forEach((y, j) => expect(Math.abs(dot(x, y) - (i === j ? 1 : 0))).toBeLessThan(1e-10)));
  l.s.forEach((s, i) => {
    expect(s).toBeGreaterThan(0);
    if (i) expect(s).toBeLessThanOrEqual(l.s[i - 1]);
  });
}

describe('拆成一疊布', () => {
  it('方的、寬的、高的都拆得開', () => {
    for (const [r, c] of [[2, 2], [5, 5], [3, 7], [9, 4], [1, 6], [6, 1], [24, 24]]) {
      const a = random(r, c);
      const l = svd(a, r, c);
      expect(l.s).toHaveLength(Math.min(r, c));
      sound(a, l);
    }
  });
  it('秩不夠的不會多生一塊出來', () => {
    const a = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const l = svd(a, 3, 3);
    expect(l.s).toHaveLength(2);
    sound(a, l);
    expect(svd(new Float64Array(16), 4, 4).s).toEqual([]);
  });
  it('σ² 是 AᵀA 的特徵值：全部加起來等於每一格平方的和', () => {
    const a = random(8, 8);
    const l = svd(a, 8, 8);
    expect(l.s.reduce((n, s) => n + s * s, 0)).toBeCloseTo(dot(a, a), 10);
    l.v.forEach((v, n) => {
      const av = Float64Array.from({ length: 8 }, (_, i) => v.reduce((t, x, j) => t + a[i * 8 + j] * x, 0));
      const atav = Float64Array.from({ length: 8 }, (_, j) => av.reduce((t, x, i) => t + a[i * 8 + j] * x, 0));
      expect(gap(atav, v.map((x) => x * l.s[n] ** 2))).toBeLessThan(1e-10);
    });
  });
  it('同樣 k 塊，隨便換別的布都疊不出更像的', () => {
    const a = random(6, 6);
    const l = svd(a, 6, 6);
    for (const k of [1, 2, 4]) {
      const best = gap(stack(l, k), a);
      // 差多少，就是沒疊上去的那幾塊
      expect(best).toBeCloseTo(Math.hypot(...l.s.slice(k)), 10);
      for (let n = 0; n < 200; n++) {
        // 別人的 k 塊布：先挑 k 個橫排，再幫它配最好的直排（投影），已經是對手的最佳狀態
        const basis: Float64Array[] = [];
        for (let i = 0; i < k; i++) {
          let v = n % 2 ? random(1, 6) : l.v[i].map((x) => x + rng.range(-0.05, 0.05));
          for (const b of basis) {
            const d = dot(v, b);
            v = v.map((x, j) => x - d * b[j]);
          }
          const len = Math.sqrt(dot(v, v));
          basis.push(v.map((x) => x / len));
        }
        const other = new Float64Array(36);
        for (let i = 0; i < 6; i++) for (const b of basis) {
          const d = dot(a.slice(i * 6, i * 6 + 6), b);
          for (let j = 0; j < 6; j++) other[i * 6 + j] += d * b[j];
        }
        expect(gap(other, a)).toBeGreaterThanOrEqual(best - 1e-12);
      }
    }
  });
  it('拿掉一塊再放回去，和沒動過一樣', () => {
    const a = random(7, 7);
    const l = svd(a, 7, 7);
    const m = stack(l, 5);
    lay(l, 2, m, -1);
    lay(l, 2, m);
    expect(gap(m, stack(l, 5))).toBeLessThan(1e-12);
  });
  it('96×96 要記的數字：疊 47 塊還划算，48 塊就比原圖多', () => {
    expect(cost(12, 96, 96)).toBe(2316);
    expect(cost(47, 96, 96)).toBeLessThan(96 * 96);
    expect(cost(48, 96, 96)).toBeGreaterThan(96 * 96);
    expect(cost(96, 96, 96)).toBe(18528);
  });
});

describe('格子紙上的圖', () => {
  const page = (on: (i: number, j: number) => boolean) => Float64Array.from({ length: GRID * GRID }, (_, n) => (on(Math.floor(n / GRID), n % GRID) ? 1 : 0));
  const need = (on: (i: number, j: number) => boolean) => svd(page(on), GRID, GRID).s.length;
  it('筆記裡講的例子都對', () => {
    expect(need((_, j) => j % 2 === 0)).toBe(1);
    expect(need((i, j) => (i + j) % 2 === 0)).toBe(2);
    expect(need((i, j) => i > 3 && i < 9 && j > 2 && j < 12)).toBe(1);
    expect(need((i) => i === 5)).toBe(1);
  });
  it('一條斜線要 16 塊，而且一樣大', () => {
    const l = svd(page((i, j) => i === j), GRID, GRID);
    expect(l.s).toHaveLength(16);
    for (const s of l.s) expect(s).toBeCloseTo(1, 12);
  });
  it('找得到空的那排，或一模一樣的兩排', () => {
    expect(twins(page((i, j) => i === j && i !== 6))).toEqual({ row: true, empty: 6 });
    expect(twins(page((i, j) => i === j || (i === 9 && j === 4) || (i === 4 && j === 9)))).toEqual({ row: true, at: [4, 9] });
    expect(twins(page((i, j) => i === j))).toBeNull();
  });
});

describe('轉、拉、再轉', () => {
  const { m } = CLOCKS[3];
  it('三步走完就是原來的矩陣，翻面的也是', () => {
    for (const a of [m, CLOCKS[1].m, [1, 0, 0, 1], [0.3, -2, 1.1, 0.4], [0, 1, 1, 0]] as const) {
      walk(steps(a), 3).forEach((x, i) => expect(x).toBeCloseTo(a[i], 10));
      walk(steps(a), 0).forEach((x, i) => expect(x).toBeCloseTo([1, 0, 0, 1][i], 12));
    }
  });
  it('第一步和第三步只轉不拉，第二步之後十字剛好在橫直方向', () => {
    const s = steps(m);
    const [a, b, c, d] = walk(s, 1);
    expect(a * a + c * c).toBeCloseTo(1, 12);
    expect(a * b + c * d).toBeCloseTo(0, 12);
    const [e, f, g, h] = walk(s, 2);
    const v = [Math.cos(s.v), Math.sin(s.v)];
    expect(g * v[0] + h * v[1]).toBeCloseTo(0, 12);
    expect(Math.abs(e * v[0] + f * v[1])).toBeCloseTo(s.s[0], 12);
  });
  it('方鐘四分之一圈裡只有一個角度，出來還是直角', () => {
    const s = steps(m);
    expect(crossed(m, s.v)).toBeCloseTo(Math.PI / 2, 10);
    let flips = 0;
    let was = crossed(m, 0.001) > Math.PI / 2;
    for (let t = 0.001; t < Math.PI / 2; t += 0.001) {
      const now = crossed(m, t) > Math.PI / 2;
      if (now !== was) flips++;
      was = now;
    }
    expect(flips).toBe(1);
    expect(s.s[0]).toBeCloseTo(2.3028, 3);
    expect(s.s[1]).toBeCloseTo(1.3028, 3);
  });
});
