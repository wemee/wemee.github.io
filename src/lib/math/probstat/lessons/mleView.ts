/** 第 4 課的鏡頭：腳印走多遠、洞挖多深，都要整個看得到。純函式，不碰畫面 */
import { clamp } from '@/lib/kit';
import type { View } from '@/lib/math/paper';
import { FEET, best, peak, type Roof } from './mle';
import { SAND } from './mleArt';

/** 帳篷布的份量：密度 1 畫成幾步高 */
export const AREA = 15;
/** 尖帳篷的紅色長條，一條佔幾步深 */
export const ROW = 0.44;

export interface Need {
  left: number;
  right: number;
  /** 地面以上、以下幾步 */
  up: number;
  down: number;
}

export interface Scene {
  roof: Roof;
  feet: readonly number[];
  /** 柱子在哪 */
  at: number;
  open: boolean;
  /** 還有哪個位置也要看得到（虛線的腳印） */
  also?: number;
}

/** 字和按鈕要用小的那一套：窄的手機，和橫拿的手機 */
export const tight = (w: number, h: number): boolean => w < 600 || h < 430;

/** 紅色佔到地底下幾步深（從沙地底下算起） */
export const depth = ({ roof, feet, at }: Pick<Scene, 'roof' | 'feet' | 'at'>): number =>
  roof === 'round' ? Math.max(...feet.map((x) => Math.abs(x - at))) : 0.3 + feet.length * ROW;

/** 一定要看得到的範圍，單位是步 */
export function need(scene: Scene, small: boolean): Need {
  const { roof, feet, open, also } = scene;
  const xs = also === undefined ? feet : [...feet, also];
  return {
    left: Math.min(small ? 0.3 : 0.1, ...xs),
    right: Math.max(small ? 11.2 : 11.9, ...xs),
    // 還沒挖的時候天空要夠高，帳篷才拉得上去
    up: open ? Math.max(peak(roof, best(roof, feet).width), peak(roof, best(roof, FEET).width)) * AREA : small ? 8 : 7.6,
    down: open ? SAND + depth(scene) + 0.2 : small ? 2.2 : 1.6,
  };
}

/** 橫拿又不夠寬：帳篷靠右站，左邊讓給字和按鈕 */
const slim = (w: number, h: number): boolean => tight(w, h) && w > 600 && w < 700;

/** 四邊各要留多少 px：左上角的百分比、右邊的鏟子、紅色下面的字和按鈕 */
export function room(w: number, h: number, open: boolean): { left: number; right: number; top: number; bottom: number } {
  const small = tight(w, h);
  // 橫拿的時候兩邊很空，字和按鈕都在旁邊，不用讓上下
  const flat = small && w > 600;
  return {
    left: small ? 20 : 28,
    right: small ? 50 : 84,
    top: !open ? 10 : slim(w, h) ? 106 : flat ? 74 : small ? 146 : 178,
    bottom: !open ? 10 : flat ? 46 : small ? 96 : 116,
  };
}

/** w、h 是紙露出來的地方（扣掉紙邊）。回傳的範圍長寬比跟它一樣，多出來的平均分（橫拿又不夠寬的時候都給左邊） */
export function frame(n: Need, w: number, h: number, open: boolean): View {
  const { left, right, top, bottom } = room(w, h, open);
  const [wide, tall] = [n.right - n.left, n.up + n.down];
  const u = Math.max(Math.min((w - left - right) / wide, (h - top - bottom) / tall), 3);
  const x = n.left - left / u - ((w - left - right - wide * u) / u) * (open && slim(w, h) ? 1 : 0.5);
  const y = -n.down - bottom / u - (h - top - bottom - tall * u) / u / 2;
  return { x: [x, x + w / u], y: [y, y + h / u] };
}

/** 這個鏡頭是不是整個框得住 */
export function inside(lens: View, n: Need, w: number, h: number, open: boolean): boolean {
  const { left, right, top, bottom } = room(w, h, open);
  const u = w / (lens.x[1] - lens.x[0]);
  const slack = -0.5;
  return (
    (n.left - lens.x[0]) * u - left >= slack &&
    (lens.x[1] - n.right) * u - right >= slack &&
    (-n.down - lens.y[0]) * u - bottom >= slack &&
    (lens.y[1] - n.up) * u - top >= slack
  );
}

/** 手還抓著東西的時候鏡頭只退後、不拉近，而且只動剛好框得住的那麼多 */
export function cover(lens: View, n: Need, w: number, h: number, open: boolean): View {
  const { left, right, top, bottom } = room(w, h, open);
  const u = Math.min(w / (lens.x[1] - lens.x[0]), (w - left - right) / (n.right - n.left), (h - top - bottom) / (n.up + n.down));
  const slide = ([a, b]: readonly [number, number], size: number, low: number, high: number) => {
    const long = size / u;
    const start = clamp((a + b - long) / 2, high - long, low);
    return [start, start + long] as const;
  };
  return { x: slide(lens.x, w, n.left - left / u, n.right + right / u), y: slide(lens.y, h, -n.down - bottom / u, n.up + top / u) };
}
