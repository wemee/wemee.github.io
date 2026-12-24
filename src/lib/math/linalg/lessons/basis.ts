/**
 * 換基底這一課的規則：同一張紙、同一顆糖，你用方格子數，她用斜格子數。
 * b1、b2 是她的兩枝箭頭，用你的格子寫。她的 (x, y) 就是沿 b1 走 x 步、再沿 b2 走 y 步。
 */
import type { Pt } from '../../paper/pen';

export interface Basis {
  b1: Pt;
  b2: Pt;
}

export const area = ({ b1, b2 }: Basis) => b1[0] * b2[1] - b1[1] * b2[0];

/** 她的數字 → 你的數字：B[v]，一定算得出來 */
export const toMine = ({ b1, b2 }: Basis, [x, y]: Pt): Pt => [b1[0] * x + b2[0] * y, b1[1] * x + b2[1] * y];

/** 兩枝箭頭快要疊在一起：格子剩一條縫，報不出別的地方 */
export const FLAT = 0.04;
export const isFlat = (b: Basis) => Math.abs(area(b)) < FLAT * Math.max(Math.hypot(...b.b1) * Math.hypot(...b.b2), 1e-9) || Math.hypot(...b.b1) < 0.1 || Math.hypot(...b.b2) < 0.1;

/** 你的數字 → 她的數字：B⁻¹v。格子壓扁了就沒有答案 */
export function toHers(b: Basis, [x, y]: Pt): Pt | null {
  if (isFlat(b)) return null;
  const d = area(b);
  return [(x * b.b2[1] - y * b.b2[0]) / d, (b.b1[0] * y - b.b1[1] * x) / d];
}

/** 兩枝箭頭互相垂直 */
export const isSquare = ({ b1, b2 }: Basis) => Math.abs(b1[0] * b2[0] + b1[1] * b2[1]) < 0.02 * Math.hypot(...b1) * Math.hypot(...b2);

const near = (a: number, b: number, d = 1e-6) => Math.abs(a - b) < d;
export const sameSpot = (a: Pt, b: Pt, d = 1e-6) => near(a[0], b[0], d) && near(a[1], b[1], d);

/** 戳下去的地方，吸到最近的格子點。grids 是現在紙上看得到的格子 */
export function snap(at: Pt, grids: readonly Basis[], reach: number): Pt {
  let best = at;
  let least = reach;
  for (const b of grids) {
    const c = toHers(b, at);
    if (!c) continue;
    const spot = toMine(b, [Math.round(c[0]), Math.round(c[1])]);
    const d = Math.hypot(spot[0] - at[0], spot[1] - at[1]);
    if (d < least) [best, least] = [spot, d];
  }
  return best;
}

export const MINE: Basis = { b1: [1, 0], b2: [0, 1] };

/** 一張紙條：她的格子，和她嘴裡的數字 */
export interface Slip extends Basis {
  says: Pt;
}

/** 開場的笑話：每一張照自己的格子數都會撲空 */
export const SLIPS: readonly Slip[] = [
  { b1: [1, 1], b2: [-1, 1], says: [2, 1] },
  { b1: [2, 1], b2: [0, 1], says: [1, 2] },
  { b1: [1, 0], b2: [1, 1], says: [1, 2] },
  { b1: [-1, 1], b2: [2, 1], says: [1, 2] },
];

/** 第一題：描圖紙不給看，只有兩枝箭頭 */
export const ASK: Slip = { b1: [1, 2], b2: [-1, 1], says: [2, -1] };
/** 第二題：糖在這裡，換你用她的數字寫 */
export const TELL: Slip = { b1: [2, -1], b2: [1, 1], says: [-1, 1] };
/** 第三題：一排斜斜的糖，都在同一條過原點的線上 */
export const LINE: Pt = [2, 1];
export const ROW: readonly Pt[] = [-0.9, -0.45, 0.5, 1, 1.5, 1.9].map((k) => [LINE[0] * k, LINE[1] * k]);
export const START: Basis = { b1: [1, -0.4], b2: [0.3, 1.2] };

/** 紙上只寫一位小數，看起來是 0 就算 0 */
export const NIL = 0.05;

/** 每顆糖的第 i 個數字都是 0，格子也不准是扁的。第三題要的是第二個（i = 1） */
export const lined = (b: Basis, i: 0 | 1 = 1) => !isFlat(b) && ROW.every((v) => Math.abs(toHers(b, v)![i]) < NIL);

/** 箭頭快要順著那排糖的時候，吸到同一條線上 */
export function comb(at: Pt): Pt {
  const k = (at[0] * LINE[0] + at[1] * LINE[1]) / (LINE[0] ** 2 + LINE[1] ** 2);
  const on: Pt = [LINE[0] * k, LINE[1] * k];
  return Math.hypot(at[0] - on[0], at[1] - on[1]) < 0.07 * Math.hypot(...at) ? on : at;
}

/** 拖箭頭時的手感：靠近整數、靠近和另一枝垂直，就吸過去 */
export function settle(at: Pt, other: Pt): Pt {
  const whole: Pt = [Math.round(at[0] * 2) / 2, Math.round(at[1] * 2) / 2];
  if (Math.hypot(whole[0] - at[0], whole[1] - at[1]) < 0.09 && Math.hypot(...whole) > 0.3) return whole;
  const r = Math.hypot(...other) || 1;
  const n: Pt = [-other[1] / r, other[0] / r];
  const up = at[0] * n[0] + at[1] * n[1];
  const lean = (at[0] * other[0] + at[1] * other[1]) / r;
  if (Math.abs(lean) < 0.07 * Math.hypot(...at) && Math.abs(up) > 0.3) return [n[0] * up, n[1] * up];
  return at;
}
