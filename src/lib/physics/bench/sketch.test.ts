import { describe, expect, it } from 'vitest';
import { compare } from './bet';
import { drag, flat, isLine, join, lift, press, type Drawn, type Tip } from './sketch';

const N = 96;
const NEAR = 12;
const at = (f: number) => Math.round(f * (N - 1));
const curve = (f: (t: number) => number) => Float64Array.from({ length: N }, (_, i) => f(i / (N - 1)));
/** 手指從 a 畫到 b（0～1），每隔幾格才收到一次位置 */
const swipe = (f: (t: number) => number, a: number, b: number, old: Drawn | null = null, moves = 24) => {
  const tip = (t: number): Tip => ({ at: t * (N - 1), y: f(t) });
  let line = press(N, tip(a));
  for (let k = 1; k <= moves; k++) line = drag(line, tip(a + ((b - a) * (k - 1)) / moves), tip(a + ((b - a) * k) / moves));
  return join(old, line, NEAR);
};
/** 看得到的那一段裡，相鄰兩格最多差多少 */
const steepest = (line: Drawn) => {
  let most = 0;
  for (let i = line.from + 1; i <= line.to; i++) most = Math.max(most, Math.abs(line[i] - line[i - 1]));
  return most;
};

const decay = (t: number) => 100 * Math.exp(-3.65 * t);
const cooling = (t: number) => 25 + 70 * Math.exp(-2 * t);
const wave = (t: number) => 50 + 40 * Math.sin(t * 9);

/** 圓螢幕看得到這條線的那一段（高度 0～100）：四角在玻璃外面，手指畫不到 */
const inGlass = (f: (t: number) => number) => {
  const seen = Array.from({ length: 201 }, (_, i) => i / 200).filter((t) => Math.hypot(t - 0.5, f(t) / 100 - 0.5) < 0.48);
  return [seen[0], seen[seen.length - 1]] as const;
};

describe('沒畫到的兩端不算他猜的', () => {
  it.each([['衰減', decay], ['變涼', cooling], ['來回晃', wave]] as const)('%s：只畫中間七成，畫對了就是很準', (_, f) => {
    for (const [a, b] of [[0.15, 0.85], [0.85, 0.15], [0.12, 0.88], [0.02, 0.98], [0.3, 0.85]]) {
      const line = swipe(f, a, b);
      const { off, alike } = compare(line, curve(f));
      expect(off).toBeLessThan(0.03);
      expect(alike).toBeGreaterThan(0.99);
      expect(steepest(line)).toBeLessThan(12);
    }
  });

  it('圓螢幕只畫得到玻璃裡的那一段，一樣很準', () => {
    for (const f of [decay, cooling]) {
      const [a, b] = inGlass(f);
      expect(a).toBeGreaterThan(0.07);
      expect(compare(swipe(f, a, b), curve(f)).off).toBeLessThan(0.03);
    }
  });

  it('猜錯的還是錯，差最多的地方落在他畫到的範圍裡', () => {
    const line = swipe((t) => 100 - 90 * t, 0.15, 0.85);
    const { off, worst } = compare(line, curve(decay));
    expect(off).toBeGreaterThan(0.2);
    expect(worst).toBeGreaterThanOrEqual(0.14);
    expect(worst).toBeLessThanOrEqual(0.86);
  });

  it('兩端沿用最近的高度，拿去算不會冒出怪數字', () => {
    const line = swipe(decay, 0.15, 0.85);
    expect(line[0]).toBe(line[line.from]);
    expect(line[N - 1]).toBe(line[line.to]);
    expect(Math.max(...line)).toBeLessThan(decay(0.14));
  });
});

describe('一筆畫出來的線', () => {
  it.each([7, 40, 333])('手指回報 %i 次位置，斜線都是直的，沒有鋸齒', (moves) => {
    for (const [a, b] of [[0.13, 0.87], [0.87, 0.13]]) {
      const line = swipe((t) => 100 * t, a, b, null, moves);
      for (let i = line.from + 1; i < line.to; i++) expect(line[i]).toBeCloseTo((100 * i) / (N - 1), 6);
    }
  });

  it('手指停在原地上下動，線頭跟著它', () => {
    const line = drag(press(N, { at: 40, y: 10 }), { at: 40, y: 10 }, { at: 40, y: 70 });
    expect(line[40]).toBe(70);
  });
});

describe('分好幾筆畫', () => {
  it('重畫一條比較短的，舊線的頭尾不會留下來變成懸崖', () => {
    const old = swipe(() => 20, 0.02, 0.98);
    const line = swipe((t) => 60 + 20 * t, 0.15, 0.85, old);
    expect([line.from, line.to]).toEqual([at(0.15), at(0.85)]);
    expect(steepest(line)).toBeLessThan(2);
  });

  it('只修一小段：其他地方原封不動，接縫是斜坡不是懸崖', () => {
    const old = swipe(() => 20, 0.02, 0.98);
    const line = swipe(() => 50, 0.4, 0.6, old);
    expect([line.from, line.to]).toEqual([old.from, old.to]);
    expect(line[at(0.5)]).toBe(50);
    expect(line[at(0.2)]).toBe(20);
    expect(steepest(line)).toBeLessThan(6);
  });

  it('從舊的線上接著往外畫，前面留著', () => {
    const old = swipe(decay, 0.05, 0.6);
    const line = swipe(decay, 0.58, 0.95, old);
    expect(line.from).toBe(old.from);
    expect(line.to).toBeGreaterThanOrEqual(at(0.95));
    expect(compare(line, curve(decay)).off).toBeLessThan(0.03);
  });

  it('一點一點點過去會連成線；連過半個螢幕才算猜了', () => {
    const dot = (t: number, old: Drawn | null) => join(old, press(N, { at: at(t), y: 100 * t }), NEAR);
    let line = dot(0.1, null);
    expect(isLine(line)).toBe(false);
    line = dot(0.4, line);
    expect(isLine(line)).toBe(false);
    line = dot(0.9, line);
    expect(isLine(line)).toBe(true);
    expect(line[at(0.6)]).toBeCloseTo(60, 0);
    // 往左邊補也一樣
    expect(dot(0, line).from).toBe(0);
  });

  it('線畫好了又不小心點到，線不會壞掉', () => {
    const old = swipe(decay, 0.1, 0.9);
    expect(join(old, press(N, { at: at(0.5), y: 95 }), NEAR)).toBe(old);
  });
});

it('鍵盤：從平的線開始抬，抬到還沒畫的地方就算畫到那裡', () => {
  const line = lift(flat(N, 0), 40, 10, 0, 100);
  expect([line.from, line.to]).toEqual([0, N - 1]);
  expect(line[40]).toBe(10);
  expect(line[80]).toBeCloseTo(0);
  expect(lift(swipe(decay, 0.2, 0.8), 2, 500, 0, 100).from).toBe(2);
  expect(Math.max(...lift(line, 40, 500, 0, 100))).toBe(100);
});
