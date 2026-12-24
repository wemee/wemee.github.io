import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { EarTest, LIVES, RUNGS, verdict } from './ear';
import { keysOf } from './keys';
import { claimed, CUTS, envelope, hzOf, measure, midiOf, NM_PER_MS, overlap, samples, shapeOf, speedOf } from './packet';
import { crests, lookSpan } from './peek';

const slant = shapeOf('slant');

describe('波包與頻譜', () => {
  it('斜剪剛好碰到下限，剪多短都一樣', () => {
    for (const length of [1.6, 3.2, 6, 12]) expect(measure((x) => envelope('slant', x / length), { k0: 4 }).product).toBeCloseTo(0.5, 4);
    expect(slant.times).toBeCloseTo(1, 5);
    expect(slant.sigmaT).toBeCloseTo(0.25, 5);
    // σ_t·σ_f = 1/4π
    expect(slant.sigmaT * slant.sigmaF).toBeCloseTo(1 / (4 * Math.PI), 6);
  });

  it('別的剪法只會更差，沒有人低於下限', () => {
    for (const cut of CUTS) expect(shapeOf(cut).times).toBeGreaterThan(0.99999);
    expect(shapeOf('square').times).toBeGreaterThan(1.3);
    expect(shapeOf('double').times).toBeGreaterThan(2);
  });

  it('中心在哪不影響寬度', () => {
    const shape = (x: number) => envelope('slant', x / 4.8);
    const a = measure(shape, { k0: 4 });
    const b = measure(shape, { k0: -9 });
    expect(b.meanK).toBeCloseTo(-9, 3);
    expect(b.dk).toBeCloseTo(a.dk, 6);
  });

  it('剪成兩段：頻譜長條紋，間距是兩段距離的倒數', () => {
    const { bright } = shapeOf('double');
    // 兩段相隔 0.72 個長度
    expect(bright(0.5 / 0.72)).toBeLessThan(0.02);
    expect(bright(1 / 0.72)).toBeGreaterThan(0.4);
  });

  it('螢幕上寫的 ±Hz 是對的：剩 20 毫秒是 ±16 Hz，La 到下一個半音是 26 Hz', () => {
    expect((slant.sigmaF * 1000) / 20).toBeCloseTo(15.9, 1);
    expect(hzOf(70) - hzOf(69)).toBeCloseTo(26.2, 1);
    expect(midiOf(hzOf(61))).toBeCloseTo(61, 9);
  });

  it('長的只有一個鍵認領，短的有一堆；低音比高音難認', () => {
    expect(claimed(slant, 69, 200)).toBe(1);
    expect(claimed(slant, 69, 4)).toBeGreaterThanOrEqual(7);
    expect(claimed(slant, 60, 8)).toBeGreaterThan(claimed(slant, 81, 8));
  });

  it('兩座山疊多少，和直接積分的一樣', () => {
    const ms = 12;
    const sigma = (slant.sigmaF * 1000) / ms;
    const pdf = (f: number) => Math.exp(-(f * f) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI));
    let sum = 0;
    for (let f = -400; f < 400; f += 0.1) sum += Math.min(pdf(f), pdf(f - 26)) * 0.1;
    expect(overlap(26, ms, slant.sigmaF)).toBeCloseTo(sum, 3);
    expect(overlap(26, 200, slant.sigmaF)).toBeLessThan(0.001);
  });

  it('一顆一顆量，疊起來就是那座山', () => {
    const rng = createRng(5);
    const qs = Array.from({ length: 6000 }, () => slant.draw(rng.next()));
    const mean = qs.reduce((a, b) => a + b) / qs.length;
    expect(Math.abs(mean)).toBeLessThan(0.02);
    expect(Math.sqrt(qs.reduce((a, b) => a + (b - mean) ** 2, 0) / qs.length)).toBeCloseTo(slant.sigmaF, 1);
  });

  it('電子：關在 0.1 奈米裡，速度至少糊掉每秒 580 公里', () => {
    // 標準差 0.1 nm ＝ 長度 0.4 nm
    expect(speedOf(slant.sigmaF, 0.4)).toBeCloseTo(579, 0);
    const hbar = 1.054571817e-34;
    expect(speedOf(slant.sigmaF, 20 * NM_PER_MS) * 1000).toBeCloseTo(hbar / (2 * 9.1093837e-31 * 0.5e-9), -1);
  });

  it('聽到的那一段：頭尾是安靜的，長度跟著刀走', () => {
    for (const cut of CUTS) {
      const s = samples(cut, 30, 440, 48000);
      expect(Math.max(...s.slice(0, 20).map(Math.abs), ...s.slice(-20).map(Math.abs))).toBeLessThan(0.01);
      expect(Math.max(...s)).toBeGreaterThan(0.9);
    }
    expect(samples('slant', 60, 440, 48000).length / samples('slant', 6, 440, 48000).length).toBeCloseTo(10, 1);
  });
});

describe('琴鍵', () => {
  it('桌機三個八度、手機一個八度，後半截和音高軸對齊', () => {
    for (const [from, to, whites] of [[48, 84, 22], [65, 76, 7]]) {
      const keys = keysOf(from, to);
      expect(keys).toHaveLength(to - from + 1);
      expect(keys.filter((k) => !k.black)).toHaveLength(whites);
      const n = to - from + 1;
      for (const k of keys) {
        const center = (k.midi - from + 0.5) / n;
        expect(center).toBeGreaterThan(k.x);
        expect(center).toBeLessThan(k.x + k.w);
      }
      const last = keys.filter((k) => !k.black).at(-1)!;
      expect(last.x + last.w).toBeCloseTo(1, 9);
    }
  });
});

describe('耳力測驗', () => {
  /** 剩 ms 以上聽得出來的人；再短就是瞎猜 */
  const run = (limit: number, seed: number) => {
    const rng = createRng(seed);
    const test = new EarTest();
    while (!test.over) test.answer(test.ms >= limit || rng.chance(0.5));
    return test;
  };

  it('全對就爬到底，全錯三次就停在門口', () => {
    expect(run(0, 1).reached).toBe(RUNGS.at(-1));
    const bad = new EarTest();
    for (let i = 0; i < LIVES; i++) bad.answer(false);
    expect([bad.over, bad.reached]).toEqual([true, null]);
    expect(run(0, 1).log.length).toBeLessThanOrEqual(13);
  });

  it('量出來的極限靠得住：瞎猜的人過不了幾格，聽得到 12 毫秒的人不會被說成 60', () => {
    const rungs = (limit: number) => Array.from({ length: 2000 }, (_, s) => run(limit, s).rung);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b) / xs.length;
    expect(mean(rungs(Infinity))).toBeLessThan(2.9);
    const twelve = rungs(12);
    expect(Math.min(...twelve)).toBeGreaterThanOrEqual(5);
    // 運氣會讓人多過一點，平均不到一格
    expect(mean(twelve) - 5).toBeLessThan(1);
  });

  it('不管押多少、撐到哪，都有一句講得通的話', () => {
    for (const guess of [null, ...RUNGS.keys()]) {
      for (const reached of [null, ...RUNGS]) {
        for (const looked of [false, true]) expect(verdict(guess, reached, 0.5, looked)).not.toMatch(/undefined|NaN|null/);
        expect(verdict(guess, reached, 0.2, true)).not.toMatch(/耳朵|聽/);
      }
    }
  });

  it('頁面上棒球那句的零沒有數錯：145 公克、定到 0.1 毫米', () => {
    const blur = 1.054571817e-34 / (2 * 0.145 * 1e-4);
    expect(Math.round(blur * 1e30)).toBe(4);
    expect(blur.toFixed(31).slice(2).match(/^0*/)![0]).toHaveLength(29);
  });
});

describe('用看的考', () => {
  it('每一格都數得出疏密：短到長都看得到兩個以上的波峰，差半音會錯開，窗子只有 260 px 也不會擠在一起', () => {
    for (const ms of RUNGS) {
      const px = 260 / lookSpan(ms);
      const [low, high] = [hzOf(69), hzOf(70)];
      const seen = crests(low, ms);
      expect(seen.length, `${ms}`).toBeGreaterThanOrEqual(2);
      expect((seen[1] - seen[0]) * px).toBeGreaterThan(14);
      // 同樣是第 n 個波峰，兩段差幾個 px
      const drift = seen.map((t) => Math.abs(t - (Math.round((t * low) / 1000 - 0.25) + 0.25) * (1000 / high)) * px);
      expect(Math.max(...drift), `${ms}`).toBeGreaterThan(4);
    }
    // 長的那幾格剛好差了快一格，一眼就看得出來
    expect(lookSpan(120) * (hzOf(70) - hzOf(69)) / 1000).toBeGreaterThan(0.8);
  });
});
