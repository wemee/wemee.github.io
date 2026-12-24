import { describe, expect, it } from 'vitest';
import { CLIP_UP, hang, plan, ropeAt, type Layout } from './svdDraw';

/** 前幾塊大、後面一長串小的，和照片差不多 */
const photo = Array.from({ length: 96 }, (_, i) => 40 / (i + 1) ** 1.2);
/** 從小手機到大螢幕都排一次，回報哪些大小、哪一條沒守住 */
const broken = (rules: (l: Layout, w: number, h: number) => Record<string, boolean>): string[] => {
  const out: string[] = [];
  const test = (w: number, h: number) => {
    for (const [rule, ok] of Object.entries(rules(plan(w, h), w, h))) if (!ok) out.push(`${w}×${h} ${rule}`);
  };
  for (let w = 620; w <= 1700; w += 40) for (let h = 540; h <= 1300; h += 10) test(w, h);
  for (let w = 320; w < 620; w += 15) for (let h = 370; h <= 700; h += 10) test(w, h);
  return out;
};

describe('奇異值分解的版面', () => {
  it('任何大小，按鈕都不碰夾子能到的地方，也不碰布', () => {
    expect(broken((l, _, h) => {
      const { tools: t } = l;
      const bottom = t.y + t.h;
      if (bottom < l.rope.y) return { 按鈕碰到夾子: l.rope.y - CLIP_UP - bottom >= 8 };
      const { stops, hangs, basket } = hang(l, photo);
      return {
        按鈕出紙: bottom <= h - 6,
        夾子碰到按鈕: stops.every((s) => ropeAt(l, s.x) + 2 + CLIP_UP < t.y),
        布碰到按鈕: hangs.every((b) => b.y + b.h + 7 < t.y),
        籃子碰到按鈕: basket!.y + basket!.h + (l.small ? 0 : 26) <= t.y,
      };
    })).toEqual([]);
  });
  it('右邊那欄不出紙、不碰圖，三行字不壓到夾子；靜音鈕和圖錯開', () => {
    expect(broken((l, w) => {
      const { art, one } = l;
      return {
        布太小: one.w > (l.small ? 40 : 80),
        布碰到圖: one.x - 24 >= art.x + art.w - 1,
        布出紙: one.x + one.w <= w - 9,
        字出紙: l.small || one.x + 200 <= w,
        字碰到夾子: l.small || one.y + one.h + 116 < l.rope.y - CLIP_UP,
        靜音鈕碰到圖: l.small || art.x >= 56,
      };
    })).toEqual([]);
  });
});
