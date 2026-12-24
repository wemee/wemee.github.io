/** 依螢幕大小決定場地：牆多大、板子放哪、球多快。桌機是寬牆，手機把下面留給拇指 */
import type { Field } from './core';
import { fitText, type Mask } from './wall';

/** 頂端細條的高度，球在它下面彈 */
export const BAR = 52;

/** keep：牆已經打到一半了，換螢幕時行數不能變，只縮放 */
export function fieldFor(w: number, h: number, glyphs: Mask[], keep?: Mask): { field: Field; mask: Mask } {
  const tall = h > w;
  /** 手機橫著拿：高度只剩一點點 */
  const flat = h < 480;
  const floor = tall ? 60 : 56;
  const room = [w * (tall ? 0.9 : 0.84), h * (tall ? 0.36 : flat ? 0.38 : 0.45)] as const;
  const { mask, cell } = keep ? { mask: keep, cell: Math.min(room[0] / keep.w, room[1] / keep.h) } : fitText(glyphs, ...room);
  // 手機上三個字的牆很扁，往下放一點：上面空出來的地方，球鑽上去可以彈很久
  const spare = tall ? Math.max(0, h * 0.36 - mask.h * cell) * 0.4 : 0;
  const paddleY = h - floor - (tall ? 74 : flat ? 38 : 56);
  const field: Field = {
    w,
    h: h - floor,
    top: BAR,
    ox: (w - mask.w * cell) / 2,
    oy: BAR + (flat ? 18 : 34) + spare,
    cell,
    // 開打後那兩行字的高度：breakout.astro 的 .ask，手機的輸入框撐到 46 px，橫拿時字和框並排
    lowest: paddleY - (tall ? 128 : flat ? 56 : 106),
    paddleY,
    paddleW: tall ? Math.max(84, w * 0.25) : Math.max(120, Math.min(w * 0.125, h * 0.24)),
    ballR: Math.min(tall ? 9 : 13, Math.max(6, cell * 0.62)),
    speed: h * (tall ? 0.6 : 0.74),
  };
  return { field, mask };
}
