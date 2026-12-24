import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { CLOSE, FEW, LENGTH, MANY, NEAT, TRUTH, aim, areaTo, bill, even, halve, review, scraps, slideSeam, snip, strips, whale } from './riemann';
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
  // 手機的鯨魚 363 px 寬，桌機 1147
  it.each([[363, 32], [1147, 64]])('鯨魚寬 %d px：%d 張以內，點哪一個 px 都剪得開', (wide, most) => {
    const ux = wide / LENGTH;
    for (const cuts of [[], [1.2, 2.2, 3.4, 9], ...[2, 4, 8, 16, 32, 64].filter((n) => n <= most).map(even)]) {
      for (let px = 0; px <= wide; px += 3) {
        const at = aim(cuts, px / ux, 10 / ux);
        if (at === null) throw new Error(`${cuts.length + 1} 張，點 ${px} px 剪不開`);
        // 落在手指旁邊，而且兩張都看得見
        expect(Math.abs(at * ux - px)).toBeLessThanOrEqual(10.01);
        const edges = [0, ...cuts, LENGTH];
        expect(Math.min(...edges.map((c) => Math.abs(c - at))) * ux).toBeGreaterThan(3.5);
        expect(snip(cuts, at, 0)).toHaveLength(cuts.length + 1);
      }
    }
  });
  it('窄到不能再剪就說不行', () => expect(aim(even(64), 5, 10 / 30)).toBeNull());
  it('拖刀口：搬過去；拖到撞上隔壁或鯨魚的頭尾，兩張黏回一張', () => {
    const cuts = [3, 6, 9];
    expect(slideSeam(cuts, 1, 7, 0.2)).toEqual([3, 7, 9]);
    for (const x of [8.9, 9, 11]) expect(slideSeam(cuts, 1, x, 0.2)).toEqual([3, 9]);
    expect(slideSeam(cuts, 0, 0.1, 0.2)).toEqual([6, 9]);
    expect(slideSeam(cuts, 2, LENGTH, 0.2)).toEqual([3, 6]);
    expect(cuts).toEqual([3, 6, 9]);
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

describe('老師的提示：照著做一定會變好', () => {
  const look = (cuts: number[], pin: number, halved = true) => review(strips({ cuts, pin }), pin, halved);
  const gap = (cuts: number[], pin: number) => Math.abs(paste(cuts, pin).gap);
  /** 亂剪 n 張：真人剪得不平均，但不會剪出一條線 */
  const messy = (seed: number, n: number) => {
    const rng = createRng(seed);
    let cuts: number[] = [];
    while (cuts.length + 1 < n) cuts = snip(cuts, rng.range(0, LENGTH), 0.12);
    return cuts;
  };
  /** 一般人會推的地方 */
  const PINS = [0, 0.25, 0.4, 0.5, 0.6, 1];

  it('驗收時的那一疊：圖釘在正中間、剪不平均，不會再叫人移圖釘', () => {
    const seven = [1.2, 2.2, 3.4, 4.4, 5.2, 6, 9];
    const cuts = halve(halve(halve(seven)));
    const seen = look(cuts, 0.5);
    expect(cuts).toHaveLength(MANY - 1);
    expect(seen.text).toContain('太寬');
    expect(seen.text).not.toContain('圖釘');
    expect(seen.ring).toBeDefined();
  });
  it('叫人換圖釘的時候，推到中間真的比較準', () => {
    let said = 0;
    for (let seed = 1; seed <= 12; seed++) for (const pin of PINS) {
      for (const n of [FEW, 20, 40, MANY]) {
        const cuts = messy(seed, n);
        if (!look(cuts, pin).text.includes('換個地方')) continue;
        said++;
        const better = n <= FEW ? paste(cuts, 0.5).wrong < paste(cuts, pin).wrong : gap(cuts, 0.5) < gap(cuts, pin);
        expect(better).toBe(true);
      }
    }
    expect(said).toBeGreaterThan(40);
  });
  it('說「圈起來的太寬」的時候，把那一張剪開真的比較準，重貼平均剪就過關', () => {
    let said = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const cuts = messy(seed, 40);
      const seen = look(cuts, 0.5);
      if (!seen.text.includes('太寬')) continue;
      said++;
      const { a, b } = strips({ cuts, pin: 0.5 })[seen.ring!];
      expect(gap(snip(cuts, (a + b) / 2, 0), 0.5)).toBeLessThan(gap(cuts, 0.5));
    }
    expect(said).toBeGreaterThan(20);
    expect(look(even(MANY), 0.5).goal).toBe(1);
  });
  it('超過 64 張，再準也明講超過了', () => {
    const cuts = halve(halve(snip(even(16), 5, 0)));
    expect(cuts).toHaveLength(67);
    expect(gap(cuts, 0.5)).toBeLessThan(CLOSE);
    expect(look(cuts, 0.5)).toEqual({ stuck: true, text: '68 張，超過 64 張了。按「重貼」從頭來' });
  });
  it('把圖釘慢慢推到剛好抵銷，不算過', () => {
    const cuts = even(16);
    let [low, high] = [0, 0.5];
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (paste(cuts, mid).gap < 0) low = mid;
      else high = mid;
    }
    expect(gap(cuts, low)).toBeLessThan(CLOSE);
    const seen = look(cuts, low, false);
    expect(seen.goal).toBeUndefined();
    expect(seen.text).toContain('湊巧');
  });
  it('說過關就真的過關；沒過的分數看起來也不會像過了', () => {
    for (let seed = 1; seed <= 8; seed++) for (const pin of PINS) for (const n of [5, FEW, 40, MANY, 70]) for (const halved of [true, false]) {
      const cuts = messy(seed, n);
      const b = paste(cuts, pin);
      const seen = look(cuts, pin, halved);
      if (seen.goal === 0) expect(n <= FEW && b.wrong <= NEAT).toBe(true);
      if (seen.goal === 1) expect(n <= MANY && Math.abs(b.gap) < CLOSE).toBe(true);
      if (seen.goal === undefined && n <= FEW) expect(Number(/貼錯 ([\d.]+)/.exec(seen.text)![1])).toBeGreaterThan(NEAT);
    }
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
