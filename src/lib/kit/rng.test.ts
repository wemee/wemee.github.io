import { describe, expect, it } from 'vitest';
import { createRng, dailySeed, taipeiDate } from './rng';

/** 從 src/lib/games/artillery/random.ts 跑出來的前三個 */
const OLD_4242 = [0.5467061335220933, 0.27860878920182586, 0.9312369171530008];

describe('createRng', () => {
  it('同種子同結果，和舊遊戲的 mulberry32(4242) 逐個相同', () => {
    const rng = createRng(4242);
    expect([rng.next(), rng.next(), rng.next()]).toEqual(OLD_4242);
    expect(createRng('a').next()).toBe(createRng('a').next());
    expect(createRng('a').next()).not.toBe(createRng('b').next());
  });

  it('int 頭尾都抽得到，而且平均', () => {
    const rng = createRng(1);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) counts[rng.int(1, 6) - 1]++;
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });

  it('shuffle 不動原陣列，六種排列機率相同', () => {
    const rng = createRng(2);
    const source = [1, 2, 3];
    const seen = new Map<string, number>();
    for (let i = 0; i < 60_000; i++) {
      const order = rng.shuffle(source).join('');
      seen.set(order, (seen.get(order) ?? 0) + 1);
    }
    expect(source).toEqual([1, 2, 3]);
    expect(seen.size).toBe(6);
    for (const count of seen.values()) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });

  it('gauss 的平均與標準差', () => {
    const rng = createRng(3);
    const samples = Array.from({ length: 50_000 }, () => rng.gauss(10, 2));
    const mean = samples.reduce((a, b) => a + b) / samples.length;
    const sd = Math.sqrt(samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length);
    expect(mean).toBeCloseTo(10, 1);
    expect(sd).toBeCloseTo(2, 1);
    expect(samples.every(Number.isFinite)).toBe(true);
  });

  it('range、chance、pick', () => {
    const rng = createRng(4);
    for (let i = 0; i < 1000; i++) {
      const v = rng.range(-2, 3);
      expect(v >= -2 && v < 3).toBe(true);
      expect(['a', 'b']).toContain(rng.pick(['a', 'b']));
    }
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
  });
});

describe('每日題', () => {
  it('台灣時間午夜換日', () => {
    expect(taipeiDate(new Date('2026-12-24T15:59:59Z'))).toBe('2026-12-24');
    expect(taipeiDate(new Date('2026-12-24T16:00:00Z'))).toBe('2026-12-25');
    expect(taipeiDate(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01');
  });

  it('不同遊戲、不同天，種子不同', () => {
    const now = new Date('2026-12-24T00:00:00Z');
    expect(dailySeed('snake', now)).toBe('snake:2026-12-24');
    expect(createRng(dailySeed('snake', now)).next()).not.toBe(createRng(dailySeed('maze', now)).next());
  });
});
