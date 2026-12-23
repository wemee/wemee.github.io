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
 * 畫面永遠鋪滿地圖，不會露出圖紙外面。
 */
export function frame(spots: Spot[], width: number, height: number, pad: Pad = {}, maxScale = Infinity): View {
  const { top = 0, right = 0, bottom = 0, left = 0 } = pad;
  const xs = spots.map((s) => s.x);
  const ys = spots.map((s) => s.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = Math.min((width - left - right) / Math.max(x1 - x0, 0.001), (height - top - bottom) / Math.max(y1 - y0, 0.001));
  const cover = Math.max(width / WORLD.width, height / WORLD.height);
  const scale = Math.max(cover, Math.min(fit, maxScale));
  // 面板佔掉的地方不算，把重點放在剩下那塊的中央
  const cx = (x0 + x1) / 2 - (left - right) / 2 / scale;
  const cy = (y0 + y1) / 2 - (top - bottom) / 2 / scale;
  return keepOnPaper({ width, height, cx, cy, scale });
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
