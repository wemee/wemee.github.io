import { describe, expect, it } from 'vitest';
import { apart, field, rank } from './bayesLayout';
import { CROWD, LIMIT, PENCIL_MAX, START, TOSS_MAX, VOICES, cumulative, fateAt, flagAt, heads, keeps, meanOf, moveFlag, peakOf, posterior, retest, shape, share, stand, type Flag, type World } from './bayes';

/** 掃過一堆世界，三支旗子能拔到的地方都有 */
const worlds: World[] = [];
for (const sick of [5, 10, 37, 100, 250, 500]) for (const miss of [0, 1, 3, sick - 1]) for (const alarm of [0, 0.01, 0.09, 0.3, 0.5]) worlds.push({ sick, hit: 1 - Math.min(miss, sick - 1) / sick, alarm });

describe('一千個人', () => {
  it('開場：98 個陽性裡只有 9 個真的病', () => {
    const h = heads(START);
    expect(h).toEqual({ sick: 10, caught: 9, missed: 1, wronged: 89, clear: 901, positive: 98 });
    expect(share(h)).toBeCloseTo(9 / 98, 12);
  });

  it('抓到率拉滿也沒用，只到 10 / 99', () => expect(share(heads({ ...START, hit: 1 }))).toBeCloseTo(10 / 99, 12));

  it('本來就可疑的人（一成有病）才驗，就過半了', () => {
    expect(share(heads({ ...START, sick: 100 }))).toBeGreaterThan(0.5);
    expect(posterior({ ...START, sick: 100 })).toBeCloseTo(0.09 / (0.09 + 0.081), 12);
  });

  it('誤判壓到剩 9 個人，也剛好一半', () => expect(share(heads({ ...START, alarm: 9 / 990 }))).toBe(0.5));

  it('人頭加起來永遠是一千，而且和公式只差四捨五入', () => {
    for (const w of worlds) {
      const h = heads(w);
      expect(h.missed + h.caught + h.wronged + h.clear).toBe(CROWD);
      expect(Math.min(h.missed, h.caught, h.wronged, h.clear)).toBeGreaterThanOrEqual(0);
      const exact = { caught: w.sick * w.hit, wronged: (CROWD - w.sick) * w.alarm };
      expect(Math.abs(h.caught - exact.caught)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(h.wronged - exact.wronged)).toBeLessThanOrEqual(0.5);
      expect(posterior(w)).toBeCloseTo(share(exact), 10);
    }
  });

  it('連驗三次：9 / 98 → 8 / 16 → 7 / 8，和「上次的答案當下次的起點」算出來一致', () => {
    const one = heads(START);
    const two = retest(one, START);
    const three = retest(two, START);
    expect(two).toEqual({ caught: 8, wronged: 8 });
    expect(three).toEqual({ caught: 7, wronged: 1 });
    // 公式：1% → 9.2% → 50% → 91%。畫面數的是人頭，第三次剩八個人，八分之七是 88%
    let p = START.sick / CROWD;
    for (let k = 1; k <= 3; k++) {
      p = (p * START.hit) / (p * START.hit + (1 - p) * START.alarm);
      expect(posterior(START, k)).toBeCloseTo(p, 12);
    }
    expect(posterior(START, 2)).toBeCloseTo(0.5025, 3);
    // 筆記寫的四個數字是公式的
    expect([0, 1, 2, 3].map((k) => Math.round(posterior(START, k) * 100))).toEqual([1, 9, 50, 91]);
    expect(Math.round(share(three) * 100)).toBe(88);
  });
});

describe('三支旗子', () => {
  it('人照順序排，每一種人的數目都對', () => {
    for (const w of worlds) {
      const h = heads(w);
      const count = { missed: 0, caught: 0, wronged: 0, clear: 0 };
      for (let i = 0; i < CROWD; i++) count[fateAt(i, h)]++;
      expect(count).toEqual({ missed: h.missed, caught: h.caught, wronged: h.wronged, clear: h.clear });
    }
  });

  it('旗子放在哪裡，就會站在哪裡；放手不會自己跑掉', () => {
    for (const w of worlds) for (const flag of ['sick', 'miss', 'alarm'] as Flag[]) {
      const at = flagAt(flag, heads(w));
      const again = moveFlag(flag, at, w);
      expect(flagAt(flag, heads(again))).toBe(at);
      expect(heads(again)).toEqual(heads(w));
    }
  });

  it('拔到底也不會打架：漏 ≤ 病 ≤ 冤，比例都在範圍裡', () => {
    for (const w of worlds) for (const flag of ['sick', 'miss', 'alarm'] as Flag[]) for (const n of [-50, 0, 3, 99, 640, 2000]) {
      const next = moveFlag(flag, n, w);
      const h = heads(next);
      expect(next.sick).toBeGreaterThanOrEqual(LIMIT.sickMin);
      expect(next.sick).toBeLessThanOrEqual(LIMIT.sickMax);
      expect(h.missed).toBeLessThan(h.sick + 1);
      expect(flagAt('miss', h)).toBeLessThanOrEqual(flagAt('sick', h));
      expect(flagAt('sick', h)).toBeLessThanOrEqual(flagAt('alarm', h));
      expect(h.positive).toBeGreaterThan(0);
    }
  });
});

describe('版面', () => {
  /** [整張紙的寬、高、左邊讓給紙邊多少]。最小的是橫拿的小手機；最後兩個比 CSS 給的下限還矮 */
  const papers = [[1280, 748, 371], [1920, 1028, 400], [900, 700, 320], [390, 473, 0], [375, 400, 0], [320, 400, 0], [844, 335, 0], [667, 330, 0], [568, 330, 0], [932, 378, 320], [844, 240, 0], [390, 200, 0]];

  it('不管紙多大，每一樣都有地方站：由上到下不重疊，人不會小到看不見', () => {
    for (const [w, h, margin] of papers) {
      const side = w < 600 || h < 430 ? 14 : 34;
      const f = field(w, h, margin + side, w - side);
      const order = [f.pole, f.feet, f.last, f.facts, f.counts, f.lineTop, f.lineFeet, f.ruler];
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(f.feet - f.size).toBeGreaterThanOrEqual(f.pole);
      expect(f.cols * f.rows).toBeGreaterThanOrEqual(CROWD);
      expect(f.size).toBeGreaterThan(6.5);
      // 三支旗子一開始不會疊在一起
      expect(apart(f.cols, f.w)).toBe(true);
      // 98 個人排隊：手機也看得出是人
      expect(rank(98, f).h).toBeGreaterThan(h >= 330 ? 17 : 15);
      for (const n of [1, 8, 16, 250, 750]) expect(rank(n, f).h).toBeGreaterThan(5);
      // CSS 保證紙至少 330px 高，這時尺和答案都在紙裡面
      if (h >= 330) expect(f.ruler + 58).toBeLessThanOrEqual(h + 1e-9);
    }
  });

  it('人群底下的兩句話不會疊在一起：寫不下同一行就分兩行', () => {
    // 桌機 19px 的手寫字實際量到最長是 401px 和 342px（各有五成、全部驗得出來的時候）
    for (let wide = 380; wide <= 1200; wide += 4) {
      const f = field(wide + 68, 760, 34, wide + 34);
      if (f.s) continue;
      if (f.oneRow) expect(wide, `寬 ${wide}`).toBeGreaterThanOrEqual(401 + 342 + 16);
      // 分兩行的時候，第二句和底下的人數之間要放得下
      else expect(f.counts - f.facts, `寬 ${wide}`).toBeGreaterThanOrEqual(27 + 30);
    }
  });
});

describe('兩百個人猜圖釘', () => {
  it('鉛筆和墨水沒有差別，只看加起來', () => expect(shape({ up: 3, side: 1 }, { up: 2, side: 7 })).toEqual(shape({ up: 0, side: 0 }, { up: 5, side: 8 })));

  it('丟一次：每個答案照 p 留人，再站滿，就是下一座山', () => {
    // 不用 Beta 的公式，直接照「改口」的規則做，看是不是走到同一座山
    const n = 400;
    const seen = { up: 0, side: 0 };
    let hill = Array.from({ length: n }, () => 1 / n);
    for (const up of [true, false, true, true, false, true, true, true, false, true]) {
      hill = hill.map((v, i) => v * keeps((i + 0.5) / n, up));
      const all = hill.reduce((s, v) => s + v, 0);
      hill = hill.map((v) => v / all);
      seen[up ? 'up' : 'side']++;
      const f = cumulative(shape({ up: 0, side: 0 }, seen), n);
      hill.forEach((v, i) => expect(Math.abs(v - (f[i + 1] - f[i]))).toBeLessThan(2e-5));
    }
  });

  it('兩百個人一個不多一個不少，平均也站在對的地方', () => {
    for (const up of [0, 1, 5, PENCIL_MAX, PENCIL_MAX + TOSS_MAX]) for (const side of [0, 2, PENCIL_MAX, PENCIL_MAX + TOSS_MAX]) {
      const ab = shape({ up, side }, { up: 0, side: 0 });
      for (const n of [24, 38, 60]) {
        const row = stand(ab, n, VOICES);
        expect(row).toHaveLength(n);
        expect(row.reduce((s, v) => s + v, 0)).toBe(VOICES);
        expect(Math.min(...row)).toBeGreaterThanOrEqual(0);
        const mean = row.reduce((s, v, i) => s + v * (i + 0.5), 0) / n / VOICES;
        expect(Math.abs(mean - meanOf(ab))).toBeLessThan(0.016);
      }
    }
  });

  it('沒帶看法時，山頂就是丟出來的比例；平的沒有山頂', () => {
    expect(peakOf(shape({ up: 0, side: 0 }, { up: 7, side: 3 }))).toBeCloseTo(0.7, 12);
    expect(peakOf({ a: 1, b: 1 })).toBeNaN();
  });

  it('心裡丟過二十次的人，真的丟二十次，剛好被說服一半', () => {
    const before = meanOf(shape({ up: 0, side: 20 }, { up: 0, side: 0 }));
    const free = meanOf(shape({ up: 0, side: 0 }, { up: 20, side: 0 }));
    expect(meanOf(shape({ up: 0, side: 20 }, { up: 20, side: 0 }))).toBeCloseTo((before + free) / 2, 12);
  });
});
