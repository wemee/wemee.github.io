import { describe, expect, it } from 'vitest';
import { LENGTH, TRUTH, areaTo, bill, even, halve, scraps, snip, strips, whale } from './riemann';
import { GOAL, RULES, TRACKS, estimate, places } from './riemann-race';

const paste = (cuts: number[], pin: number) => bill(strips({ cuts, pin }));

describe('鯨魚的面積', () => {
  it('和很細很細的長條加起來一樣', () => {
    const n = 20000;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (whale(((i + 0.5) / n) * LENGTH) * LENGTH) / n;
    expect(TRUTH).toBeCloseTo(sum, 5);
    expect(areaTo(LENGTH) - areaTo(0)).toBeCloseTo(TRUTH, 6);
  });
  it('多貼的減掉沒貼到的，就是貼出來的減掉真的', () => {
    for (const pin of [0, 0.3, 0.5, 1]) {
      const b = paste([1, 2.5, 4, 7.7], pin);
      expect(b.over - b.under).toBeCloseTo(b.gap, 3);
      expect(b.pasted - TRUTH).toBeCloseTo(b.gap, 6);
      expect(b.wrong).toBeCloseTo(b.over + b.under, 9);
    }
  });
});

describe('剪', () => {
  it('對半剪：張數兩倍，每張都是一半寬', () => {
    let cuts: number[] = [];
    for (const n of [2, 4, 8, 16]) {
      cuts = halve(cuts);
      expect(cuts).toHaveLength(n - 1);
      expect(cuts).toEqual(even(n).map((c) => expect.closeTo(c, 9)));
    }
  });
  it('剪一刀會照順序插進去，太靠近舊刀口就不剪', () => {
    expect(snip([3, 9], 6, 0.1)).toEqual([3, 6, 9]);
    const cuts = [3, 9];
    expect(snip(cuts, 3.05, 0.1)).toBe(cuts);
  });
});

/** 每次都剪最爛的那張，從中間剪 */
function picky(pin: number, sheets: number): number {
  let cuts: number[] = [];
  while (cuts.length + 1 < sheets) {
    const w = strips({ cuts, pin }).reduce((a, b) => (a.over + a.under > b.over + b.under ? a : b));
    cuts = snip(cuts, (w.a + w.b) / 2, 0);
  }
  return paste(cuts, pin).wrong;
}

describe('筆記上寫的事', () => {
  const gaps = (pin: number) => [16, 32, 64, 128].map((n) => Math.abs(paste(even(n), pin).gap));
  it('釘在邊邊，紙多一倍，誤差剩一半', () => {
    const g = gaps(0);
    for (let i = 1; i < g.length; i++) expect(g[i - 1] / g[i]).toBeGreaterThan(1.9);
    for (let i = 1; i < g.length; i++) expect(g[i - 1] / g[i]).toBeLessThan(2.3);
  });
  it('釘在中間，紙多一倍，誤差剩四分之一', () => {
    const g = gaps(0.5);
    for (let i = 1; i < g.length; i++) expect(g[i - 1] / g[i]).toBeGreaterThan(3.7);
    for (let i = 1; i < g.length; i++) expect(g[i - 1] / g[i]).toBeLessThan(4.3);
  });
  it('紅角繞圖釘轉半圈，會補到圖釘另一邊：轉完落在同一張紙裡', () => {
    for (const s of strips({ cuts: even(8), pin: 0.5 })) {
      for (const c of scraps(s).filter((q) => q.fits)) {
        const [a, b] = [2 * s.at - c.b, 2 * s.at - c.a];
        expect(a).toBeGreaterThanOrEqual(s.a - 1e-6);
        expect(b).toBeLessThanOrEqual(s.b + 1e-6);
      }
    }
  });
  it('左右平均（梯形法）的誤差大約是中點的兩倍，方向相反', () => {
    const cuts = even(64);
    const [l, m, r] = [0, 0.5, 1].map((pin) => paste(cuts, pin).gap);
    expect((l + r) / 2 / m).toBeGreaterThan(-2.2);
    expect((l + r) / 2 / m).toBeLessThan(-1.8);
  });
});

describe('兩題考試都要懂了才會過', () => {
  it('8 張：平均切不過、釘在邊邊不過；釘中間、專剪最爛的就過', () => {
    expect(paste(even(8), 0.5).wrong).toBeGreaterThan(1.8);
    expect(picky(0, 8)).toBeGreaterThan(1.8);
    expect(picky(0.5, 8)).toBeLessThan(1.8);
  });
  it('64 張差不到 0.01：釘在邊邊不過，釘在中間才過', () => {
    expect(Math.abs(paste(even(64), 0).gap)).toBeGreaterThan(0.01);
    expect(Math.abs(paste(even(64), 1).gap)).toBeGreaterThan(0.01);
    expect(Math.abs(paste(even(64), 0.5).gap)).toBeLessThan(0.01);
    expect(Math.abs(paste(even(32), 0.5).gap)).toBeGreaterThan(0.01);
  });
});

describe('賽跑', () => {
  const [square, , , sine, cubic] = TRACKS;
  it('六題的標準答案都對', () => {
    for (const t of TRACKS) expect(estimate(t, 2048, 'simpson')).toBeCloseTo(t.truth, 8);
  });
  it('辛普森碰到三次以內的函數，只用一張紙就到終點', () => {
    for (const t of [square, cubic]) expect(places(t, 'simpson', 0)[0]).toBeGreaterThanOrEqual(GOAL);
  });
  it('每題跑完都有人到終點', () => {
    for (const t of TRACKS) expect(Math.max(...RULES.map((r) => places(t, r, 10)[10]))).toBeGreaterThanOrEqual(GOAL);
  });
  it('平常左邊每跳 0.3 位、中間 0.6 位；頭尾一樣高的時候左邊追上來', () => {
    const pace = (t: (typeof TRACKS)[number], rule: 'left' | 'mid') => {
      const p = places(t, rule, 9);
      return (p[9] - p[4]) / 5;
    };
    expect(pace(square, 'left')).toBeCloseTo(0.3, 1);
    expect(pace(square, 'mid')).toBeCloseTo(0.6, 1);
    expect(pace(sine, 'left')).toBeCloseTo(0.6, 1);
  });
});
