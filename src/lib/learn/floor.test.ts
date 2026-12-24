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
    const legs = hops(told, stones, 730, false).map(ends);
    expect(legs).toHaveLength(stones.length + 1);
    stones.forEach((s, i) => {
      expect(legs[i].tail).toEqual([s.x + 15, s.y + s.h / 2]);
      expect(legs[i + 1].head).toEqual([s.x + s.w - 15, s.y + s.h / 2]);
    });
  });
  it('手機一欄：每顆從左上的孔進、左下的孔出', () => {
    const stones = [rect(0, 0, 350), rect(0, 90, 350), rect(0, 180, 350, 120)];
    const legs = hops(told, stones, 360, true).map(ends);
    stones.forEach((s, i) => {
      expect(legs[i].tail).toEqual([20, s.y + 15]);
      expect(legs[i + 1].head).toEqual([20, s.y + s.h - 15]);
    });
  });
  it('整條線都在畫面裡，不管那句話停在哪裡、石頭離右邊多近', () => {
    const xs = (d: string) => {
      const out: number[] = [];
      let x = 0;
      for (const [, op, args] of d.matchAll(/([MCLQc])([^MCLQc]*)/g)) {
        const n = args.trim().split(/\s+/).map(Number);
        for (let i = 0; i < n.length; i += 2) out.push(op === 'c' ? x + n[i] : n[i]);
        x = out.at(-1)!;
      }
      return out;
    };
    const phone = [rect(0, 0, 358), rect(0, 90, 358), rect(0, 180, 358, 120)];
    const tablet = [rect(6, 0, 380), rect(400, 0, 366), rect(6, 100, 380), rect(400, 100, 366)];
    for (const [stones, width, pad] of [[phone, 358, 16], [tablet, 772, 24]] as const) {
      for (let end = 20; end <= width; end += 13) {
        const all = hops(rect(0, -50, end, 24), [...stones], width + pad - 5, stones === phone).flatMap(xs);
        expect(Math.max(...all)).toBeLessThanOrEqual(width + pad - 5);
        expect(Math.min(...all)).toBeGreaterThan(-48);
      }
    }
  });
  it('沒有石頭就沒有線', () => expect(hops(told, [], 600, false)).toEqual([]));
});
