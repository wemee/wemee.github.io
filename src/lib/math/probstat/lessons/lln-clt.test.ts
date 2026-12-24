import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { BINS, CAUCHY, UGLY, WIDE, average, blank, BEAT, borrowed, cauchy, densityAt, ending, facts, needs, percent, pick, pickCauchy, strike, toss, worlds, xOf, type Hill } from './lln-clt';

const NS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const from = (f: (x: number) => number): Hill => Float64Array.from({ length: BINS }, (_, i) => Math.max(f(xOf(i)), 0));
const stroke = (...ps: [number, number][]) => {
  const hill = blank();
  ps.forEach((p, i) => strike(hill, ps[Math.max(i - 1, 0)], p));
  return hill;
};
/** 很窄的大山，加上遠遠一根小刺 */
const RARE = (() => {
  const hill = stroke([1, 1], [1.5, 1]);
  strike(hill, [9.4, 0.05], [9.4, 0.05]);
  return hill;
})();

describe('平均的分布', () => {
  it('面積都是 1，平均不變，寬度是 σ/√n', () => {
    for (const hill of [UGLY[1], from(() => 1), from((x) => Math.exp(-x))]) {
      const f = facts(hill);
      for (const row of average(hill, [1, 2, 4, 32, 64, 4096])) {
        const xs = Array.from(row.density, (_, i) => row.lo + i * row.step);
        const mass = row.density.reduce((a, b) => a + b, 0) * row.step;
        const mean = row.density.reduce((a, b, i) => a + b * xs[i], 0) * row.step;
        const sd = Math.sqrt(row.density.reduce((a, b, i) => a + b * (xs[i] - mean) ** 2, 0) * row.step);
        expect(Math.abs(mass - 1), `n=${row.n}`).toBeLessThan(0.004);
        expect(Math.abs(mean - f.mean)).toBeLessThan(0.02);
        expect(Math.abs(sd / row.sd - 1)).toBeLessThan(0.02);
        // 暈開只會胖一點點，漏斗還是 1/√n
        expect(row.sd / (f.sd / Math.sqrt(row.n))).toBeLessThan(1.065);
      }
    }
  });

  it('和真的去抓的結果一樣', () => {
    const rng = createRng(7);
    const hill = UGLY[0];
    const mass = facts(hill).mass;
    const N = 2500;
    for (const n of [2, 4, 16]) {
      const [row] = average(hill, [n]);
      const means = Array.from({ length: N }, () => {
        let s = 0;
        for (let i = 0; i < n; i++) s += pick(hill, rng, mass);
        return s / n;
      }).sort((a, b) => a - b);
      let cum = 0;
      let j = 0;
      let worst = 0;
      row.density.forEach((v, i) => {
        cum += v * row.step;
        const x = row.lo + (i + 0.5) * row.step;
        while (j < N && means[j] <= x) j++;
        worst = Math.max(worst, Math.abs(j / N - cum));
      });
      expect(worst, `n=${n}`).toBeLessThan(0.04);
    }
  });

  it('兩種算法在交界的地方接得起來', () => {
    const [a, b] = average(UGLY[1], [38, 39]);
    expect(Math.abs(a.bell - b.bell)).toBeLessThan(0.01);
    for (const x of [2, 3, 4]) expect(Math.abs(densityAt(a, x) - densityAt(b, x))).toBeLessThan(0.05);
  });

  it('兩座一樣高的山，2 個平均是三座，不是兩座：1/4、1/2、1/4', () => {
    const [, two] = average(UGLY[3], [1, 2]);
    const share = (lo: number, hi: number) => two.density.reduce((s, v, i) => s + (two.lo + i * two.step >= lo && two.lo + i * two.step < hi ? v * two.step : 0), 0);
    expect(share(0, 3.2)).toBeCloseTo(0.25, 1);
    expect(share(3.2, 6.8)).toBeCloseTo(0.5, 1);
    expect(share(6.8, 10)).toBeCloseTo(0.25, 1);
  });
});

describe('像不像鐘', () => {
  it('幫你亂畫的都夠醜，32 個平均後都像鐘；最後一排只會越來越像', () => {
    for (const hill of UGLY) {
      const bells = average(hill, NS).map((r) => r.bell);
      expect(bells[0]).toBeLessThan(0.45);
      expect(bells[9]).toBeGreaterThan(0.965);
      for (let i = 1; i < bells.length; i++) expect(bells[i]).toBeGreaterThan(bells[i - 1] - 0.005);
    }
  });
  it('兩題挑戰都做得到，而且隨便畫不會不小心過第二題', () => {
    // 門檻寫在 lln-cltMount.ts：第 1 排 < 0.4、第 32 排 >= 0.98；第 32 排 < 0.9
    const ugly = average(UGLY[0], [1, 32]);
    expect(ugly[0].bell).toBeLessThan(0.4);
    expect(ugly[1].bell).toBeGreaterThanOrEqual(0.98);
    expect(average(RARE, [32])[0].bell).toBeLessThan(0.88);
    for (const hill of [from(() => 1), from((x) => x), from((x) => Math.exp(-x)), from((x) => (x < 2 ? 1 : 0.1)), stroke([0.5, 1], [0.5, 1])]) expect(average(hill, [32])[0].bell).toBeGreaterThan(0.93);
  });
  it('紙上寫的 % 和挑戰的門檻是同一個數字：差一點點的時候不會打架', () => {
    const last = (tall: number) => {
      const hill = stroke([0.6, 1], [0.6, 1]);
      strike(hill, [9.4, tall], [9.4, tall]);
      return average(hill, [32])[0].bell;
    };
    // 驗收時抓到的那兩根柱子：四捨五入會寫 98%，紅筆卻說不夠
    const close = Array.from({ length: 8 }, (_, i) => last(0.34 + i * 0.01)).filter((b) => b >= 0.975 && b < 0.98);
    expect(close.length).toBeGreaterThan(0);
    for (const b of close) expect(percent(b)).toBe(97);
    expect([0.3999, 0.4, 0.8999, 0.9, 0.9799, 0.98, 1].map(percent)).toEqual([39, 40, 89, 90, 97, 98, 100]);
  });
  it('最難纏的山（一整片高原加一根快看不見的針）也算得出要幾個', () => {
    const hill = from((x) => (x < 1 ? 1 : 0));
    strike(hill, [9.9, 0.021], [9.95, 0.021]);
    const n = needs(hill, 0.97);
    const [row] = average(hill, [n]);
    expect(n).toBeLessThanOrEqual(2 ** 16);
    expect(row.bell).toBeGreaterThanOrEqual(0.97);
    expect(Math.abs(row.sd / (facts(hill).sd / Math.sqrt(n)) - 1)).toBeLessThan(0.07);
  });
  it('贏過 32 的山，再往下挖還是會變成鐘', () => {
    const n = needs(RARE, 0.97);
    expect(n).toBeGreaterThan(32);
    expect(n).toBeLessThanOrEqual(8192);
    expect(average(RARE, [n])[0].bell).toBeGreaterThanOrEqual(0.97);
  });
});

it('幫你畫的不算自己畫的：點一小下還是別人的，重畫過大半才算', () => {
  for (const given of UGLY) {
    const hill = Float64Array.from(given);
    expect(borrowed(hill, given)).toBe(1);
    strike(hill, [5, 0.3], [5, 0.3]);
    expect(borrowed(hill, given)).toBeGreaterThan(0.5);
    strike(hill, [0, 0.7], [9.9, 0.4]);
    expect(borrowed(hill, given)).toBeLessThan(0.5);
  }
  expect(borrowed(blank(), UGLY[0])).toBe(0);
});

it('手畫：經過的地方才改，壓到底就是擦掉', () => {
  const hill = stroke([2, 0.8], [4, 0.4]);
  expect(hill[Math.round((3 / WIDE) * BINS - 0.5)]).toBeCloseTo(0.6, 1);
  expect(hill[Math.round((7 / WIDE) * BINS)]).toBe(0);
  strike(hill, [1, 0], [5, 0]);
  expect(facts(hill).mass).toBe(0);
  expect(average(hill, NS)).toEqual([]);
});

it('柯西：平均多少個都一樣胖', () => {
  const rng = createRng(3);
  for (const n of [1, 10, 100]) {
    const xs = Array.from({ length: 2500 }, () => {
      let s = 0;
      for (let i = 0; i < n; i++) s += pickCauchy(rng);
      return s / n;
    }).sort((a, b) => a - b);
    expect(Math.abs((xs[1875] - xs[625]) / (2 * CAUCHY.half) - 1), `n=${n}`).toBeLessThan(0.13);
  }
  let s = 0;
  for (let x = -5000; x < 5000; x += 0.05) s += cauchy(x) * 0.05;
  expect(s).toBeCloseTo(1, 2);
});

it('銅板不會補回來：差距平均停在原地、越晃越大，比例卻會靠近一半', () => {
  const rng = createRng(12);
  const ends = Array.from({ length: 1200 }, () => {
    let d = 10;
    for (let i = 0; i < 1000; i++) d = toss(rng, d);
    return d;
  });
  const mean = ends.reduce((a, b) => a + b, 0) / ends.length;
  const sd = Math.sqrt(ends.reduce((a, b) => a + (b - mean) ** 2, 0) / ends.length);
  expect(Math.abs(mean - 10)).toBeLessThan(2.5);
  expect(Math.abs(sd / Math.sqrt(1000) - 1)).toBeLessThan(0.07);
  // 1010 個裡正面的比例，九成五落在 0.5 上下 4 個百分點內
  expect(ends.filter((d) => Math.abs(d / 1010 / 2) < 0.04).length / ends.length).toBeGreaterThan(0.95);
});

it('一萬個平行時空：平均停在 10，每一條照樣亂走', () => {
  const rng = createRng(9);
  for (let i = 0; i < 4; i++) {
    const { lines, middle } = worlds(rng, 10000, 1000, 10, 400);
    expect(lines.length).toBe(400);
    expect(middle.length).toBe(1000 / BEAT + 1);
    expect(middle[0]).toBe(10);
    // 從頭到尾，不是只有終點
    for (const v of middle) expect(Math.abs(v - 10)).toBeLessThan(1.2);
    const ends = lines.map((l) => l[l.length - 1]);
    const sd = Math.sqrt(ends.reduce((a, v) => a + (v - 10) ** 2, 0) / ends.length);
    expect(Math.abs(sd / Math.sqrt(1000) - 1)).toBeLessThan(0.15);
  }
});

it('丟滿之後說的話看結果：跌破 0 的時候不會說那十個還在', () => {
  for (const end of [-40, -10, 0]) {
    expect(ending(end)).toMatch(/亂走/);
    expect(ending(end)).toMatch(/平行時空/);
    expect(ending(end)).not.toMatch(/多/);
  }
  expect(ending(-40)).toMatch(/少 40 個/);
  expect(ending(4)).toMatch(/只多 4 個/);
  expect(ending(10)).toMatch(/還是多 10 個/);
  expect(ending(52)).toMatch(/變成多 52 個/);
});
