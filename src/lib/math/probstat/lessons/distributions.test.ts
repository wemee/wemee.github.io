import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { EDGE, KINDS, MACHINES, arrive, buses, makeDrop, makePuzzle, packing, stack, whyNot, type Dials, type Kind } from './distributions';

const TRY: Record<Kind, Dials[]> = {
  normal: [{ mu: 10, sigma: 1.7 }, { mu: 5, sigma: 3.6 }],
  binomial: [{ n: 12, p: 0.5 }, { n: 8, p: 0.85 }, { n: 16, p: 0.15 }],
  poisson: [{ lambda: 1 }, { lambda: 2.5 }, { lambda: 11 }],
  exponential: [{ gap: 3 }, { gap: 10 }],
  uniform: [{ a: 5, b: 15 }, { a: 0, b: 4 }],
};
const N = 6000;
const drops = (() => {
  const rng = createRng(11);
  return Array.from({ length: N }, () => makeDrop(rng));
})();

describe.each(KINDS)('%s', (kind) => {
  const m = MACHINES[kind];

  it('掉出來的東西和理論的累積機率一致', () => {
    for (const q of TRY[kind]) {
      const xs = drops.map((d) => m.place(d, q)).sort((a, b) => a - b);
      // Kolmogorov–Smirnov：6000 個的 99.9% 臨界值約 0.025
      for (let i = 0; i <= 200; i++) {
        const x = i / 10 + 0.05;
        const share = lower(xs, x) / N;
        expect(Math.abs(share - m.upTo(x, q)), `${JSON.stringify(q)} x=${x}`).toBeLessThan(0.026);
      }
      const mean = xs.reduce((a, b) => a + b, 0) / N;
      const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / N);
      expect(Math.abs(mean - m.mean(q)) / m.sd(q)).toBeLessThan(0.05);
      expect(Math.abs(sd / m.sd(q) - 1)).toBeLessThan(0.05);
    }
  });

  it('總和（面積）是 1，而且累積是它的和', () => {
    for (const q of TRY[kind]) {
      let s = 0;
      const step = m.whole ? 1 : 0.002;
      const from = m.whole ? 0 : -20;
      for (let i = 0; i <= (120 - from) / step; i++) {
        const x = from + i * step;
        s += m.f(x, q) * step;
        if (x === 7) expect(Math.abs(s - m.upTo(m.whole ? 7 : 7.001, q))).toBeLessThan(2e-3);
      }
      expect(Math.abs(s - 1)).toBeLessThan(2e-3);
    }
  });

  it('參數夾過之後，150 個堆起來不會頂到機器', () => {
    const far = kind === 'uniform' ? [{ a: 9, b: 9 }, { a: 30, b: -5 }, { a: -9, b: 0 }] : [-99, 99].flatMap((v) => [-99, 99].map((w) => ({ mu: v, sigma: w, n: v, p: w, lambda: v, gap: v })));
    for (const q of far.map(m.keep)) {
      for (let x = 0; x <= EDGE; x += m.whole ? 1 : 0.1) expect(150 * m.f(x, q)).toBeLessThan(59);
      expect(m.mean(q)).toBeGreaterThanOrEqual(1);
      expect(m.mean(q)).toBeLessThanOrEqual(18);
    }
  });
});

describe('堆', () => {
  it.each([[40, 5.3], [17.4, 3.8]])('每一粒佔的面積都是 1（ux %d、uy %d）', (ux, uy) => {
    const pack = packing(ux, uy);
    const cont = stack(new Array(50).fill(7.01), false, pack);
    expect(cont[49]!.y - cont[0]!.y).toBeCloseTo(49 / pack.cell, 6);
    // 珠子：一個整數上有 c 顆，疊到的高度就是 c
    const pair = 2 * pack.across - 1;
    const whole = stack(new Array(pair * 6).fill(4), true, pack) as { x: number; y: number }[];
    expect(Math.max(...whole.map((s) => s.y)) + pair / 4).toBeCloseTo(pair * 6, 6);
    expect(Math.max(...whole.map((s) => Math.abs(s.x - 4))) + 0.485 / pack.across).toBeLessThanOrEqual(0.4851);
    // 紙：一張一張
    expect(stack([3, 3, 3], true, { cell: 1, across: 0 }).map((s) => s!.y)).toEqual([0.5, 1.5, 2.5]);
  });
  it('跑出紙外的不畫', () => expect(stack([3, 25], false, packing(40, 5))[1]).toBeNull());
});

it('猜錯的每一種組合都有話說，而且不會叫你猜的那台', () => {
  for (const t of KINDS) for (const g of KINDS) if (t !== g) expect(whyNot(t, g).length).toBeGreaterThan(MACHINES[t].name.length + 12);
});

it('題目不會連續兩次同一台', () => {
  const rng = createRng(2);
  for (let i = 0; i < 200; i++) expect(makePuzzle(rng, 'poisson').kind).not.toBe('poisson');
});

describe('站牌', () => {
  const collect = (even: boolean) => {
    const rng = createRng(5);
    let [wait, gap, n, spans, count] = [0, 0, 0, 0, 0];
    for (let page = 0; page < 1500; page++) {
      const day = buses(rng, 180, 10, even);
      spans += day[day.length - 2] - day[1];
      count += day.length - 3;
      for (let i = 0; i < 20; i++, n++) {
        const a = arrive(day, rng.range(0, 180));
        wait += a.wait;
        gap += a.gap;
      }
    }
    return { wait: wait / n, gap: gap / n, between: spans / count };
  };
  it('隨機到的車：平均 10 分鐘一班，平均也要等 10 分鐘，踩進的空檔平均 20 分鐘', () => {
    const { wait, gap } = collect(false);
    expect(Math.abs(wait - 10)).toBeLessThan(0.3);
    expect(Math.abs(gap - 20)).toBeLessThan(0.5);
  });
  it('準點的車：平均等 5 分鐘', () => {
    const { wait, gap } = collect(true);
    expect(Math.abs(wait - 5)).toBeLessThan(0.1);
    expect(gap).toBeCloseTo(10, 6);
  });
  it('公車本身真的是平均 10 分鐘一班', () => {
    const rng = createRng(8);
    const long = buses(rng, 200000, 10);
    expect(Math.abs(200000 / (long.length - 2) - 10)).toBeLessThan(0.25);
  });
});

function lower(xs: readonly number[], x: number): number {
  let [lo, hi] = [0, xs.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
