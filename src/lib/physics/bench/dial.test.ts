import { describe, expect, it } from 'vitest';
import { angleOf, snap, ticksOf, valueOf, ratioOf } from './dial';

describe('旋鈕的刻度', () => {
  const linear = { min: 0, max: 5, step: 0.1 };
  const log = { min: 0.1, max: 1000, step: 0.1, scale: 'log' as const };

  it('頭、尾、中間轉到對的角度', () => {
    expect([0, 2.5, 5].map((v) => angleOf(linear, v))).toEqual([-135, 0, 135]);
    expect(angleOf(log, 10)).toBeCloseTo(0);
  });

  it('數值與行程互換不走樣，超出範圍就停在兩端', () => {
    for (const range of [linear, log]) for (const r of [0, 0.2, 0.77, 1]) expect(ratioOf(range, valueOf(range, r))).toBeCloseTo(r);
    expect(valueOf(linear, 3)).toBe(5);
    expect(angleOf(linear, -9)).toBe(-135);
  });

  it('對齊到格子，沒有浮點尾巴', () => {
    expect(snap(linear, 0.30000000000000004)).toBe(0.3);
    expect(snap({ min: 0.25, max: 2, step: 0.25 }, 1.1)).toBe(1);
    expect(snap({ min: 1, max: 9, step: 3 }, 9)).toBe(9);
  });

  it('自動挑的刻字不會擠在一起，也都在範圍內', () => {
    for (const [min, max] of [[0, 5], [0.1, 0.5], [1, 40], [-90, 90], [1.2, 3.6], [0, 1000]]) {
      const { major } = ticksOf({ min, max, step: (max - min) / 100 });
      expect(major.length).toBeGreaterThanOrEqual(3);
      expect(major.length).toBeLessThanOrEqual(8);
      for (const m of major) expect(m.at >= min - 1e-9 && m.at <= max + 1e-9).toBe(true);
    }
    expect(ticksOf(log).major.map((m) => m.at)).toEqual([0.1, 1, 10, 100, 1000]);
  });
});
