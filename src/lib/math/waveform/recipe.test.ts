import { describe, expect, it } from 'vitest';
import { CARDS, COUNT, DICTATION, PASS, SQUARE, active, align, aligned, analyse, blend, cycle, decode, encode, gain, overshoot, peak, recipe, repeats, score, shaken, squareSum, squareness, valueAt, worst } from './recipe';

const TAU = 2 * Math.PI;
const near = (a: number[], b: number[], digits = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));
const only = (...heights: number[]) => recipe((n) => heights[n - 1] ?? 0);
const wild = recipe((n) => 1 / n, (n) => n * 1.7 - 3);

describe('配方 ↔ 波形', () => {
  it('波表和公式算的一樣', () => {
    const table = cycle(wild, 512);
    for (let i = 0; i < 512; i += 37) expect(table[i]).toBeCloseTo(valueAt(wild, (TAU * i) / 512), 4);
  });
  it('拆開再疊回去是同一個配方', () => {
    const back = analyse(cycle(wild, 512)).recipe;
    near(back.amp, wild.amp, 5);
    near(back.phase.map(Math.cos), wild.phase.map(Math.cos), 4);
    near(back.phase.map(Math.sin), wild.phase.map(Math.sin), 4);
  });
  it('整條畫高一點，只有 dc 不同', () => {
    const { recipe: r, dc } = analyse(cycle(wild, 256).map((v) => v + 0.4));
    expect(dc).toBeCloseTo(0.4, 5);
    near(r.amp, wild.amp, 4);
  });
  it('教科書上的三種波：取樣拆出來就是 1/n、1/n²', () => {
    const size = 4096;
    const draw = (f: (t: number) => number) => analyse(Array.from({ length: size }, (_, i) => f((i + 0.5) / size))).recipe.amp;
    const scaled = (amp: number[]) => amp.map((a) => a / amp[0]);
    near(scaled(draw((t) => (t < 0.5 ? 1 : -1))), only(...Array.from({ length: 16 }, (_, i) => (i % 2 ? 0 : 1 / (i + 1)))).amp, 3);
    near(scaled(draw((t) => 1 - 2 * t)), recipe((n) => 1 / n).amp, 3);
    near(scaled(draw((t) => 1 - 4 * Math.abs(((t + 0.75) % 1) - 0.5))), recipe((n) => (n % 2 ? 1 / n ** 2 : 0)).amp, 3);
  });
  it('三角波的正負交替是對的：疊出來是直線，不是鼓起來的弧', () => {
    const triangle = CARDS.find((c) => c.name === '三角波')!.recipe;
    const top = Math.PI ** 2 / 8;
    for (const t of [0.05, 0.1, 0.15, 0.2]) expect(valueAt(triangle, t * TAU) / top).toBeCloseTo(4 * t, 1);
  });
});

describe('音高看重複，不看第 1 枝', () => {
  it('拿掉第 1 枝，還是一格重複一次', () => expect(repeats(only(0, 1, 0.6, 0.5))).toBe(1));
  it('只剩偶數枝，一格重複兩次，波真的是兩份一樣的', () => {
    const r = only(0, 1, 0, 0.7, 0, 0.3);
    expect(repeats(r)).toBe(2);
    expect(valueAt(r, 1)).toBeCloseTo(valueAt(r, 1 + Math.PI), 9);
  });
  it('混進一點點奇數枝就破功；幾乎看不到的不算', () => {
    expect(repeats(only(0.1, 1, 0, 0.7))).toBe(1);
    expect(repeats(only(0.01, 1, 0, 0.7))).toBe(2);
    expect(repeats(only(0, 0, 1, 0, 0, 1))).toBe(3);
  });
  it('一枝都沒拉也不會壞', () => {
    expect(active(only())).toEqual([]);
    expect(repeats(only())).toBe(1);
    expect(squareness(only())).toBe(0);
  });
});

describe('挑戰一：方的', () => {
  it('1、3、5、7 照 1/n 就過，少一枝不行', () => {
    expect(squareness(only(1, 0, 1 / 3, 0, 1 / 5, 0, 1 / 7))).toBeGreaterThan(SQUARE);
    expect(squareness(only(1, 0, 1 / 3, 0, 1 / 5))).toBeLessThan(SQUARE);
    expect(squareness(CARDS.find((c) => c.name === '方波')!.recipe)).toBeCloseTo(0.987, 2);
  });
  it('手拉得不太準也過', () => expect(squareness(only(1, 0, 0.36, 0, 0.17, 0, 0.12, 0, 0.1))).toBeGreaterThan(SQUARE));
  it('別的波都不算', () => {
    for (const { name, recipe: r } of CARDS) if (name !== '方波') expect(squareness(r), name).toBeLessThan(SQUARE);
    expect(squareness(recipe(() => 1))).toBeLessThan(SQUARE);
  });
  it('整條平移還是方的，相位亂掉就不是', () => {
    const shifted = recipe((n) => (n % 2 ? 1 / n : 0), (n) => n * 0.8);
    expect(squareness(shifted)).toBeGreaterThan(SQUARE);
    expect(squareness(shaken(shifted, mulberry(3)))).toBeLessThan(SQUARE);
  });
});

describe('挑戰三：聽寫', () => {
  const tests = DICTATION.map((d) => only(...d));
  it('配對了 100 分，相位和大小聲不扣分', () => {
    for (const t of tests) {
      expect(score(t, t)).toBe(100);
      expect(score(shaken(t, mulberry(1)), t)).toBe(100);
      expect(score({ ...t, amp: t.amp.map((a) => a * 0.6) }, t)).toBe(100);
    }
  });
  it('每枝手抖 0.06 以內都過', () => {
    const random = mulberry(9);
    for (const t of tests) for (let k = 0; k < 200; k++) {
      const hand = { ...t, amp: t.amp.map((a) => (a ? a + (random() - 0.5) * 0.12 : 0)) };
      expect(score(hand, t)).toBeGreaterThanOrEqual(PASS);
    }
  });
  it('有一枝差半格以上就不過，紅筆指得出是哪一枝', () => {
    for (const t of tests) for (let i = 1; i < 6; i++) for (const v of [0, 0.5, 1]) {
      if (t.amp[i] === v) continue;
      const hand = { ...t, amp: t.amp.map((a, k) => (k === i ? v : a)) };
      expect(score(hand, t)).toBeLessThan(PASS);
      expect(worst(hand, t)).toEqual({ n: i + 1, too: v > t.amp[i] ? '長' : '短' });
    }
  });
  it('一開始那枝正弦波分數很低', () => {
    for (const t of tests) expect(score(only(1), t)).toBeLessThan(70);
  });
});

describe('搖一搖、分享、響度', () => {
  it('搖完鉛筆一樣長，波長得不一樣', () => {
    for (const { recipe: r } of CARDS.slice(1)) {
      const s = shaken(r, mulberry(5));
      expect(s.amp).toEqual(r.amp);
      const [a, b] = [cycle(r, 128), cycle(s, 128)];
      const rms = Math.sqrt(a.reduce((m, v) => m + v * v, 0));
      expect(Math.sqrt(a.reduce((m, v, i) => m + (v - b[i]) ** 2, 0)) / rms).toBeGreaterThan(0.09);
    }
  });
  it('搖過就不整齊，整隊之後又是方的', () => {
    const messy = shaken(CARDS[3].recipe, mulberry(4));
    expect(aligned(CARDS[3].recipe)).toBe(true);
    expect(aligned(messy)).toBe(false);
    expect(squareness(messy)).toBeLessThan(SQUARE);
    expect(squareness(align(messy))).toBeGreaterThan(SQUARE);
  });
  it('走到底就是對方', () => {
    const s = shaken(wild, mulberry(2));
    const end = cycle(blend(wild, s, 1), 64);
    cycle(s, 64).forEach((v, i) => expect(end[i]).toBeCloseTo(v, 4));
    expect(blend(wild, s, 0)).toEqual(wild);
  });
  it('網址來回一趟，耳朵分不出來；壞掉的網址不理它', () => {
    for (const { recipe: r } of CARDS) {
      const text = encode(r);
      expect(text).toMatch(/^[\w-]{32}$/);
      expect(score(decode(text)!, r)).toBeGreaterThan(96);
    }
    expect(decode('')).toBeNull();
    expect(decode('A'.repeat(32))).toBeNull();
    expect(decode('*'.repeat(32))).toBeNull();
  });
  it('越多枝越大聲，但 16 枝全拉滿，一個音的最高點也不超過 1.3', () => {
    let last = 0;
    for (let k = 1; k <= COUNT; k++) {
      const r = recipe((n) => (n <= k ? 1 : 0));
      const loud = Math.sqrt(r.amp.reduce((s, a, i) => s + a * a * (8 - 7 / (i + 1)), 0)) * gain(r);
      expect(loud).toBeGreaterThan(last);
      expect(peak(cycle(r, 1024)) * gain(r)).toBeLessThan(1.3);
      last = loud;
    }
  });
});

describe('吉布斯：角上那一截不會消失', () => {
  it('項數越多越靠近跳躍高度的 8.95%，不會變成 0', () => {
    expect(overshoot(1)).toBeCloseTo((4 / Math.PI - 1) / 2, 6);
    expect(overshoot(32)).toBeCloseTo(0.0895, 3);
    expect(overshoot(200)).toBeCloseTo(0.08949, 4);
  });
  it('最高點就在 π/(2N)', () => {
    for (const terms of [2, 5, 20]) {
      const top = Math.PI / (2 * terms);
      for (const d of [-0.1, 0.1]) expect(squareSum(terms, top * (1 + d))).toBeLessThan(squareSum(terms, top));
    }
  });
});

/** 固定的亂數，測試才不會偶爾失敗 */
function mulberry(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
