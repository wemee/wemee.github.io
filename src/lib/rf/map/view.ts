/** 鏡頭：地圖座標（公里）和畫面座標（CSS px）怎麼互換 */
import { WORLD, type Spot } from './terrain';

export interface View {
  /** 畫面大小，CSS px */
  width: number;
  height: number;
  /** 畫面中央在地圖上的位置 */
  cx: number;
  cy: number;
  /** 一公里幾 px */
  scale: number;
}

export const toX = (v: View, km: number): number => (km - v.cx) * v.scale + v.width / 2;
export const toY = (v: View, km: number): number => (km - v.cy) * v.scale + v.height / 2;
export const toSpot = (v: View, px: number, py: number): Spot => ({
  x: (px - v.width / 2) / v.scale + v.cx,
  y: (py - v.height / 2) / v.scale + v.cy,
});

export interface Pad {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

/**
 * 找一個看得到所有 spots 的鏡頭。pad 是四邊被面板蓋住的 px，重要的東西會避開。
 * 平常畫面鋪滿地圖；視窗太扁或太窄、鋪滿就放不下的時候，才退遠一點露出圖廓的白邊。
 */
export function frame(spots: Spot[], width: number, height: number, pad: Pad = {}, maxScale = Infinity): View {
  const { top = 0, right = 0, bottom = 0, left = 0 } = pad;
  const xs = spots.map((s) => s.x);
  const ys = spots.map((s) => s.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = Math.min((width - left - right) / Math.max(x1 - x0, 0.001), (height - top - bottom) / Math.max(y1 - y0, 0.001));
  const cover = Math.max(width / WORLD.width, height / WORLD.height);
  const scale = Math.max(Math.min(cover, Math.max(fit, cover * 0.6)), Math.min(fit, maxScale));
  // 面板佔掉的地方不算，把重點放在剩下那塊的中央
  const cx = (x0 + x1) / 2 - (left - right) / 2 / scale;
  const cy = (y0 + y1) / 2 - (top - bottom) / 2 / scale;
  return keepOnPaper({ width, height, cx, cy, scale });
}

/** 畫面上的一塊，相對於地圖左上角的 px */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const touches = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** 人站在 (x, y) 時看得到的身體：腳底往上 tall px，左右各 half px */
export const bodyBox = (x: number, y: number, tall = 58, half = 22): Box => ({ left: x - half, right: x + half, top: y - tall, bottom: y + 6 });

/**
 * 面板蓋在地圖上時的鏡頭。把沒被蓋住的長方形空地一塊一塊拿來試，
 * 先挑沒有人被面板遮到的，再挑看得最大的。margin 是點和空地邊緣要留的距離。
 */
export function frameClear(spots: Spot[], width: number, height: number, panels: Box[], margin: Pad = {}, maxScale = Infinity): View {
  const { top = 0, right = 0, bottom = 0, left = 0 } = margin;
  const edges = (from: number, to: number, list: number[]) => [...new Set([from, to, ...list.filter((n) => n > from && n < to)])];
  const xs = edges(0, width, panels.flatMap((p) => [p.left, p.right]));
  const ys = edges(0, height, panels.flatMap((p) => [p.top, p.bottom]));
  let best = { view: frame(spots, width, height, margin, maxScale), hidden: Infinity, area: 0 };
  for (const l of xs) for (const r of xs) for (const t of ys) for (const b of ys) {
    if (r - l < 40 || b - t < 40 || panels.some((p) => touches(p, { left: l, top: t, right: r, bottom: b }))) continue;
    const view = frame(spots, width, height, { left: l + left, right: width - r + right, top: t + top, bottom: height - b + bottom }, maxScale);
    const hidden = spots.filter((s) => isHidden(view, s, panels)).length;
    const area = (r - l) * (b - t);
    const gain = best.hidden - hidden || (Math.abs(view.scale / best.view.scale - 1) > 0.001 ? view.scale - best.view.scale : area - best.area);
    if (gain > 0) best = { view, hidden, area };
  }
  return best.view;
}

/** 這個位置上的人被面板遮到，或跑出畫面 */
export function isHidden(v: View, s: Spot, panels: Box[]): boolean {
  const [x, y] = [toX(v, s.x), toY(v, s.y)];
  const body = bodyBox(x, y, 46, 14);
  return x < 0 || y < 0 || x > v.width || y > v.height || panels.some((p) => touches(p, body));
}

/**
 * 面板像牆：站不進去，會沿著邊滑開。回傳離 (x, y) 最近、整個身體都看得到的位置；
 * 整張地圖都被蓋滿時原地不動。
 */
export function stepOut(x: number, y: number, v: { width: number; height: number }, panels: Box[], tall = 58, half = 22): { x: number; y: number } {
  const body = bodyBox(0, 0, tall, half);
  // 把面板往外長一個身體，問題就變成「點不可以在框裡」
  const walls = panels.map((p) => ({ left: p.left - body.right, right: p.right - body.left, top: p.top - body.bottom, bottom: p.bottom - body.top }));
  const room = { left: -body.left, right: v.width - body.right, top: -body.top, bottom: v.height - body.bottom };
  const inside = (px: number, py: number) => walls.some((w) => px > w.left && px < w.right && py > w.top && py < w.bottom);
  const cx = Math.max(room.left, Math.min(room.right, x));
  const cy = Math.max(room.top, Math.min(room.bottom, y));
  if (!inside(cx, cy)) return { x: cx, y: cy };
  let best = { x: cx, y: cy };
  let least = Infinity;
  for (const px of [cx, ...walls.flatMap((w) => [w.left, w.right])]) {
    if (px < room.left || px > room.right) continue;
    for (const py of [cy, ...walls.flatMap((w) => [w.top, w.bottom])]) {
      const d = Math.hypot(px - x, py - y);
      if (d >= least || py < room.top || py > room.bottom || inside(px, py)) continue;
      [best, least] = [{ x: px, y: py }, d];
    }
  }
  return best;
}

export function keepOnPaper(v: View): View {
  const halfW = v.width / 2 / v.scale;
  const halfH = v.height / 2 / v.scale;
  const hold = (c: number, half: number, size: number) => (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, c)));
  return { ...v, cx: hold(v.cx, halfW, WORLD.width), cy: hold(v.cy, halfH, WORLD.height) };
}

export const mixView = (a: View, b: View, t: number): View => {
  // 倍率用等比內插，放大一千倍時速度才均勻
  const scale = a.scale * (b.scale / a.scale) ** t;
  const near = Math.abs(b.scale - a.scale) < 1e-6 ? t : (1 / a.scale - 1 / scale) / (1 / a.scale - 1 / b.scale);
  return { width: b.width, height: b.height, scale, cx: a.cx + (b.cx - a.cx) * near, cy: a.cy + (b.cy - a.cy) * near };
};
