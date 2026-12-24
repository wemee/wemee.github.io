import { describe, expect, it } from 'vitest';
import { BRANCHES, FRUITS, GRAB, MOST, derivative, holds, poly, reach, short } from './taylor';

const { wave, hill, flat } = BRANCHES;
const all = Object.values(BRANCHES);

/** 不靠公式，直接從高度抓導數：在 a 附近取 m 個點，解出剛好通過它們的多項式 */
function measured(f: (x: number) => number, a: number, n: number, h: number): number[] {
  const m = n + 9;
  const xs = Array.from({ length: m }, (_, i) => h * Math.cos((Math.PI * (i + 0.5)) / m));
  // 牛頓差商，再展開成 (x − a) 的次方
  const d = xs.map((x) => f(a + x));
  for (let j = 1; j < m; j++) for (let i = m - 1; i >= j; i--) d[i] = (d[i] - d[i - 1]) / (xs[i] - xs[i - j]);
  let c = [d[m - 1]];
  for (let i = m - 2; i >= 0; i--) {
    const next = [d[i], ...Array(c.length).fill(0)];
    c.forEach((v, k) => {
      next[k + 1] += v;
      next[k] -= v * xs[i];
    });
    c = next;
  }
  return c.slice(0, n + 1);
}

describe('係數', () => {
  it.each([['wave', 0.7], ['wave', -2.1], ['hill', 0], ['hill', 0.6], ['hill', -1.3], ['flat', 1], ['flat', -1.4]] as const)('%s 在 %f 的前 6 個，和從高度量出來的一樣', (id, a) => {
    const b = BRANCHES[id];
    const guess = measured(b.f, a, 5, 0.12);
    b.series(a, 5).forEach((c, k) => expect(Math.abs(c - guess[k])).toBeLessThan(2e-4 * Math.max(1, Math.abs(c))));
  });
  it('波浪在 0：貼紙念起來是 0、1、0、−1，一直重複', () => {
    const c = wave.series(0, 20);
    expect(c.map((_, k) => short(derivative(c, k)))).toEqual(Array.from({ length: 21 }, (_, k) => ['0', '1', '0', '−1'][k % 4]));
  });
  it('波浪在波頂：1、0、−1、0，就是第一題', () => {
    const c = wave.series(Math.PI / 2, 3);
    expect(c.map((_, k) => short(derivative(c, k)))).toEqual(['1', '0', '−1', '0']);
  });
  it('小山在 0：1、0、−2、0、24、0、−720，跟 k! 一起長大', () => {
    const c = hill.series(0, 6);
    expect(c.map((_, k) => short(derivative(c, k)))).toEqual(['1', '0', '−2', '0', '24', '0', '−720']);
  });
  it('最後那根在 0：60 張全是 0，可是旁邊明明不是 0', () => {
    expect(flat.series(0, MOST).every((v) => v === 0)).toBe(true);
    expect(flat.f(1)).toBeGreaterThan(0.36);
  });
});

describe('抱得到多遠', () => {
  it('波浪：同一個地方每多貼兩張，就抱得更遠，沒有盡頭', () => {
    let before = 0;
    for (let n = 1; n <= MOST - 1; n += 2) {
      const now = reach(wave, wave.series(0, n), 0, 1);
      expect(now).toBeGreaterThan(before);
      before = now;
    }
    expect(before).toBeGreaterThan(20);
  });
  it('小山：在 0 不管貼幾張都過不了 1', () => {
    for (let n = 0; n <= MOST; n++) expect(reach(hill, hill.series(0, n), 0, 1)).toBeLessThan(1);
    expect(reach(hill, hill.series(0, MOST), 0, 1)).toBeGreaterThan(0.95);
  });
  it('收斂半徑用根值法估，和到柱子的距離一樣', () => {
    for (const a of [0, 0.5, 1, 1.7]) {
      const c = hill.series(a, 900).slice(600);
      const limsup = Math.max(...c.map((v, i) => Math.abs(v) ** (1 / (600 + i))));
      expect(1 / limsup).toBeCloseTo(hill.radius(a), 2);
      expect(hill.radius(a)).toBeCloseTo(Math.sqrt(a * a + 1), 12);
    }
  });
});

describe('紙的後面', () => {
  it('沿著紙切下去就是樹枝本人', () => {
    for (const b of all) for (let x = -3; x <= 3; x += 0.13) expect(b.land(x, 0)).toBeCloseTo(b.f(x), 12);
  });
  it('小山的柱子剛好在 ±i', () => {
    for (const [x, y] of hill.poles) expect(hill.land(x, y)).toBe(Infinity);
    expect(hill.land(0, 0.99)).toBeGreaterThan(50);
  });
});

describe('兩顆果子', () => {
  const both = (a: number, n: number) => FRUITS.every((x) => holds(hill, hill.series(a, n), a, x));
  it('掛在 0，貼滿也抓不到右邊那顆', () => {
    for (let n = 0; n <= MOST; n++) expect(both(0, n)).toBe(false);
  });
  it('搬到中間就抓得到，而且位置很寬，不用對得剛剛好', () => {
    const share = (n: number) => {
      let hit = 0;
      for (let a = 0; a <= 1.5; a += 0.01) if (both(a, n)) hit++;
      return hit * 0.01;
    };
    expect(share(12)).toBeGreaterThan(0.2);
    expect(share(20)).toBeGreaterThan(0.35);
    expect(share(40)).toBeGreaterThan(0.4);
  });
  it('每一顆都在樹枝上，抓到的定義是手離它不到 GRAB', () => {
    const a = 0.7;
    const c = hill.series(a, 30);
    for (const x of FRUITS) if (holds(hill, c, a, x)) expect(Math.abs(poly(c, a, x) - hill.f(x))).toBeLessThan(GRAB + 0.01);
  });
});

describe('貼紙上的數字', () => {
  it('小山掛在 0：單數張一定剛好是 0，乘上階乘也不會跑出雜訊', () => {
    const c = hill.series(0, MOST);
    for (let k = 1; k <= MOST; k += 2) expect(derivative(c, k)).toBe(0);
    for (let k = 0; k <= MOST; k += 2) expect(c[k]).toBeCloseTo((-1) ** (k / 2), 9);
  });
  it.each([[0, '0'], [-1, '−1'], [0.5, '0.5'], [-0.125, '−0.13'], [24, '24'], [-720, '−720'], [40320, '4萬'], [-3628800, '−363萬'], [479001600, '4.8億'], [1e30, '爆掉'], [-1e30, '負爆']] as const)('%f 寫成 %s', (v, s) => {
    expect(short(v)).toBe(s);
  });
});
