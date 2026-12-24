/** 轉、翻、裁、縮的算術。順序固定：先翻面，再轉，最後裁；裁切框用轉完之後的 0～1 座標記 */

export interface Rect { x: number; y: number; w: number; h: number }
export interface Edit {
  /** 順時針轉幾個 90° */
  turns: 0 | 1 | 2 | 3;
  flip: boolean;
  crop: Rect;
}
export interface Size { w: number; h: number }

export const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
export const noEdit = (): Edit => ({ turns: 0, flip: false, crop: { ...FULL } });

export const upright = (s: Size, turns: number): Size => (turns % 2 ? { w: s.h, h: s.w } : s);

/** 裁完有幾個像素 */
export function croppedSize(src: Size, edit: Edit): Size {
  const s = upright(src, edit.turns);
  return { w: Math.max(1, Math.round(s.w * edit.crop.w)), h: Math.max(1, Math.round(s.h * edit.crop.h)) };
}

/** 長邊縮到 edge。不放大：放大不會變清楚，只會變胖 */
export function outputSize(cropped: Size, edge: number | null): Size {
  const long = Math.max(cropped.w, cropped.h);
  if (!edge || edge >= long) return cropped;
  const k = edge / long;
  return { w: Math.max(1, Math.round(cropped.w * k)), h: Math.max(1, Math.round(cropped.h * k)) };
}

/** 已經裁好的，再轉 90° 或翻面，框要跟著內容走 */
export function turned(edit: Edit): Edit {
  const c = edit.crop;
  return { ...edit, turns: ((edit.turns + 1) % 4) as Edit['turns'], crop: { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w } };
}
export function flipped(edit: Edit): Edit {
  const c = edit.crop;
  // 畫的時候翻面在轉之前；使用者看到的是「現在這樣左右對調」，轉了奇數次要多轉半圈才對得上
  const turns = (edit.turns % 2 ? (edit.turns + 2) % 4 : edit.turns) as Edit['turns'];
  return { turns, flip: !edit.flip, crop: { ...c, x: 1 - c.x - c.w } };
}

/**
 * 換比例：框的中心不動，面積差不多，超出去就推回來。
 * aspect 是像素的寬 ÷ 高，img 是轉好之後整張圖的大小。
 */
export function fitAspect(crop: Rect, aspect: number, img: Size): Rect {
  const a = (aspect * img.h) / img.w; // 換成 0～1 座標裡的比例
  let w = Math.sqrt(crop.w * crop.h * a);
  let h = w / a;
  const k = Math.min(1, 1 / w, 1 / h);
  w *= k;
  h *= k;
  return keepIn({ x: crop.x + crop.w / 2 - w / 2, y: crop.y + crop.h / 2 - h / 2, w, h });
}
export const keepIn = (r: Rect): Rect => ({ ...r, x: Math.min(Math.max(r.x, 0), 1 - r.w), y: Math.min(Math.max(r.y, 0), 1 - r.h) });

/**
 * 拖裁切框。hx、hy 是抓哪一邊：-1 左／上、1 右／下、0 沒抓那個方向；兩個都 0 是整個框搬走。
 * lock 是 0～1 座標裡的寬 ÷ 高，null 就自由。min 是最小邊長。
 */
export function dragCrop(from: Rect, hx: number, hy: number, dx: number, dy: number, lock: number | null, min = { w: 0.02, h: 0.02 }): Rect {
  if (!hx && !hy) return keepIn({ ...from, x: from.x + dx, y: from.y + dy });
  let l = from.x, t = from.y, r = from.x + from.w, b = from.y + from.h;
  if (hx < 0) l = Math.min(Math.max(l + dx, 0), r - min.w);
  if (hx > 0) r = Math.max(Math.min(r + dx, 1), l + min.w);
  if (hy < 0) t = Math.min(Math.max(t + dy, 0), b - min.h);
  if (hy > 0) b = Math.max(Math.min(b + dy, 1), t + min.h);
  if (!lock) return { x: l, y: t, w: r - l, h: b - t };

  // 鎖比例：拖角落以改變較多的那個方向為準；對邊（或對面的中線）不動
  let w = r - l, h = b - t;
  if (!hy || (hx && w / from.w > h / from.h)) h = w / lock;
  else w = h * lock;
  const ax = hx < 0 ? from.x + from.w : hx > 0 ? from.x : from.x + from.w / 2;
  const ay = hy < 0 ? from.y + from.h : hy > 0 ? from.y : from.y + from.h / 2;
  const roomW = hx < 0 ? ax : hx > 0 ? 1 - ax : 2 * Math.min(ax, 1 - ax);
  const roomH = hy < 0 ? ay : hy > 0 ? 1 - ay : 2 * Math.min(ay, 1 - ay);
  const k = Math.min(1, roomW / w, roomH / h);
  w *= k;
  h *= k;
  return { x: hx < 0 ? ax - w : hx > 0 ? ax : ax - w / 2, y: hy < 0 ? ay - h : hy > 0 ? ay : ay - h / 2, w, h };
}
