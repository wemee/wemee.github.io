import { describe, expect, it } from 'vitest';
import { hops } from './floor';

const rect = (x: number, y: number, w = 200, h = 80) => ({ x, y, w, h });
const told = rect(0, -50, 180, 30);
/** 一截線的頭和尾 */
const ends = (d: string) => {
  const n = d.replace(/c.*$/, '').match(/-?[\d.]+/g)!.map(Number);
  return { head: n.slice(0, 2), tail: n.slice(-2) };
};

describe('串石頭的線', () => {
  it('橫排：每顆從左邊的孔進、右邊的孔出，照順序，換排也接得上', () => {
    const stones = [rect(0, 0), rect(220, 0), rect(440, 0, 260), rect(0, 100), rect(220, 100, 180, 120)];
    const legs = hops(told, stones, 700).map(ends);
    expect(legs).toHaveLength(stones.length + 1);
    stones.forEach((s, i) => {
      expect(legs[i].tail).toEqual([s.x + 15, s.y + s.h / 2]);
      expect(legs[i + 1].head).toEqual([s.x + s.w - 15, s.y + s.h / 2]);
    });
  });
  it('手機一欄：每顆從左上的孔進、左下的孔出', () => {
    const stones = [rect(0, 0, 350), rect(0, 90, 350), rect(0, 180, 350, 120)];
    const legs = hops(told, stones, 350).map(ends);
    stones.forEach((s, i) => {
      expect(legs[i].tail).toEqual([20, s.y + 15]);
      expect(legs[i + 1].head).toEqual([20, s.y + s.h - 15]);
    });
  });
  it('沒有石頭就沒有線', () => expect(hops(told, [], 600)).toEqual([]));
});
