import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { Plot } from '@/lib/math/paper/plot';
import { EDGE, FULL, KINDS, MACHINES, STOUT, arrive, buses, lookalike, makeDrop, makePuzzle, packing, stack, whyNot, type Dials, type Kind } from './distributions';
import { dialsAt, gripsOf, type Rig } from './distributionsArt';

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
    const whole = stack(new Array(18).fill(4), true, pack) as { x: number; y: number }[];
    expect(Math.max(...whole.map((s) => s.y)) + 0.75).toBeCloseTo(18, 6);
    // 紙：一張一張
    expect(stack([3, 3, 3], true, { cell: 1, bead: 0 }).map((s) => s!.y)).toEqual([0.5, 1.5, 2.5]);
  });
  it('跑出紙外的不畫', () => expect(stack([3, 25], false, packing(40, 5))[1]).toBeNull());
});

/** 1280×800、1920×1080、390×844、360×640 的比例尺（量自畫面） */
const SCREENS = [[39.7, 5.3], [68.9, 7.8], [17, 3.56], [15.6, 2.39]] as const;

describe('掉在整數上的，看得出中間有縫', () => {
  it.each(SCREENS)('ux %d、uy %d：縫至少佔一格的三分之一，而且有 5 px', (ux, uy) => {
    const pack = packing(ux, uy);
    const spots = stack(Array.from({ length: 60 }, (_, i) => 3 + (i % 4)), true, pack) as { x: number; y: number }[];
    const half = pack.bead * 0.46;
    const gap = (1 + Math.min(...spots.map((s) => s.x - Math.round(s.x))) - half - (Math.max(...spots.map((s) => s.x - Math.round(s.x))) + half)) * ux;
    expect(gap).toBeGreaterThan(5);
    expect(gap / ux).toBeGreaterThan(1 - STOUT);
  });
  it('17 顆就分得出來：連續的一定有珠子站在縫裡', () => {
    const rng = createRng(31);
    let empty = 0;
    let rounds = 0;
    while (rounds < 200) {
      const { kind, q } = makePuzzle(rng);
      if (MACHINES[kind].whole) continue;
      rounds++;
      const spots = stack(Array.from({ length: 17 }, () => MACHINES[kind].place(makeDrop(rng), q)), false, packing(39.7, 5.3));
      if (!spots.some((s) => s && Math.abs(s.x - Math.round(s.x)) > STOUT / 2)) empty++;
    }
    expect(empty).toBe(0);
  });
});

it('對照用的形狀：中心和地上那堆一樣，畫得下', () => {
  const rng = createRng(4);
  for (let i = 0; i < 200; i++) {
    const puzzle = makePuzzle(rng);
    for (const guess of KINDS) {
      const q = lookalike(guess, puzzle);
      const m = MACHINES[guess];
      if (guess !== 'binomial') expect(Math.abs(m.mean(q) - MACHINES[puzzle.kind].mean(puzzle.q))).toBeLessThan(2.1);
      for (let x = 0; x <= EDGE; x++) expect(FULL * m.f(x, q)).toBeLessThan(61);
    }
  }
});

describe('拉機器', () => {
  // 只換算座標，不會真的畫
  const p = new Plot(null as unknown as CanvasRenderingContext2D).fit(909, 748, { x: [-0.9, 20.9], y: [0, 113], free: true }, { bottom: 148 });
  const rig: Rig = { p, top: 8, bottom: p.px([0, 64])[1], s: 1 };
  const pull = (q: Dials, dx: number, dy: number) => {
    const [[x, y]] = gripsOf('binomial', q, rig);
    return dialsAt('binomial', q, 0, [x + dx / p.ux, y - dy / p.uy], rig, q);
  };
  it('釘板直直往下拉只加排數，釘子不會歪；手抖幾 px 也不會', () => {
    for (const q of [{ n: 12, p: 0.5 }, { n: 9, p: 0.8 }, { n: 10, p: 0.2 }]) for (const dx of [0, -9, 12]) {
      const to = pull(q, dx, 140);
      expect(to.n).toBeGreaterThan(q.n + 2);
      expect(to.p).toBeCloseTo(q.p, 10);
    }
  });
  it('往旁邊拉才會歪，排數不變', () => {
    expect(pull({ n: 12, p: 0.5 }, 100, 0)).toEqual({ n: 12, p: expect.closeTo(0.5 + (100 / p.ux - 0.5) / 12, 6) });
    expect(pull({ n: 12, p: 0.5 }, -100, 0).p).toBeLessThan(0.4);
  });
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
