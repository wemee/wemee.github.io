import { describe, expect, it } from 'vitest';
import { stampSize, stampSpot } from './passStamp';
import { CLIP_UP, hang, plan, ropeAt, type Layout } from './svdDraw';
import { railSize } from './svdTurn';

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
  // 手機橫拿：圖只有 86svh 高
  for (let w = 480; w <= 940; w += 12) for (let h = 240; h < 480; h += 5) test(w, h);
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
    expect(broken((l, w, h) => {
      const { art, one } = l;
      return {
        圖太小: art.w >= Math.min(w, h) * 0.4,
        布太小: one.w > (l.small ? 40 : 80),
        布碰到圖: one.x - 24 >= art.x + art.w - 1,
        布出紙: one.x + one.w <= w - 9,
        布碰到夾子: one.y + one.h < l.rope.y - CLIP_UP,
        字出紙: l.words.x + (l.small ? (l.side ? 130 : 64) : 200) <= w,
        字碰到夾子: l.side || l.words.y + (l.small ? 57 : 76) < l.rope.y - (l.small ? 24 : CLIP_UP),
        繩子和按鈕壓到圖: !l.side || (l.rope.x0 > art.x + art.w && l.tools.x > art.x + art.w),
        按鈕太窄: l.tools.w >= 290 || !l.row,
        靜音鈕碰到圖: l.small || art.x >= 56,
      };
    })).toEqual([]);
  });
});

describe('甲上蓋的地方', () => {
  it('特徵向量：任何大小、紅針指哪裡，章都不碰鐘殼、架子和按鈕', () => {
    const bad: string[] = [];
    // [寬, 高, 紙邊, 半徑, 軸心 x, 軸心 y]，和 eigenMount 的 pads() 排出來的一樣
    const seat = (w: number, h: number, left: number) => {
      const wide = w > h * 1.5 && h < 440;
      const pad = wide ? [8, 8] : w < 620 || h < 440 ? [34, 70] : [10, 104];
      const span = w < 620 ? 4.84 : 4.6;
      const r = Math.min((w - left - 20) / span, (h - pad[0] - pad[1]) / 4.6);
      return { r, o: [left + (w - left) / 2, pad[0] + (h - pad[0] - pad[1]) / 2] as [number, number] };
    };
    for (const [w, h, left] of [[320, 318, 0], [360, 414, 0], [390, 472, 0], [430, 522, 0], [568, 275, 0], [667, 322, 0], [844, 335, 0], [820, 661, 0], [900, 648, 326], [1024, 716, 326], [1280, 748, 371], [1920, 1028, 400]]) {
      const { r, o } = seat(w, h, left);
      const shelf = w < 861 ? 82 : 116;
      const button = w < 861 ? 62 : 68;
      for (let t = 0; t < 6.28; t += 0.2) {
        const s = stampSpot({ w, h, left, shelf, button, o, r, red: [o[0] + Math.cos(t) * 2 * r, o[1] - Math.sin(t) * 2 * r] });
        const R = s.size / 2;
        const [cx, cy] = [s.x + R, s.y + R];
        const name = `${w}×${h}`;
        if (s.size < 80 || s.size > stampSize(w)) bad.push(`${name} 大小 ${s.size}`);
        if (s.x < left || s.x + s.size > w || s.y < 60) bad.push(`${name} 出紙`);
        if (cy + R > h - (cx > o[0] ? button : shelf)) bad.push(`${name} 壓到架子或按鈕`);
        if (Math.hypot(Math.max(Math.abs(cx - o[0]) - 1.24 * r, 0), Math.max(cy - o[1] - 1.24 * r, 0)) < R) bad.push(`${name} 壓到鐘`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });
});

describe('轉、拉、再轉的軌道', () => {
  it('圓球按住的時候最大，拉到哪都碰不到上面的字', () => {
    for (const small of [true, false]) {
      const { held, size, lift } = railSize(small);
      expect(lift - size * 0.6).toBeGreaterThan(held);
    }
  });
});
