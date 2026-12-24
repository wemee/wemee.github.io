/**
 * 特徵向量這一課的規則：每個鬧鐘裡裝一個 2×2 矩陣，藍針是 v（長度固定 1），紅針是 Av。
 * 兩根針落在同一條線上的方向就是特徵向量。純計算，不碰畫面。
 */
import type { Pt } from '../../paper/pen';

/** 照著唸的順序：第一列 a b，第二列 c d */
export type Quad = readonly [number, number, number, number];
export type Kind = 'twin' | 'cuckoo' | 'pocket' | 'square';

/** 一條不轉彎的線：角度 t 在 [0, π)，k 是倍率（特徵值） */
export interface Line {
  t: number;
  k: number;
}

export interface Clock {
  kind: Kind;
  name: string;
  m: Quad;
  lines: Line[];
}

const TURN = 2 * Math.PI;
export const unit = (t: number): Pt => [Math.cos(t), Math.sin(t)];
export const angle = ([x, y]: Pt): number => Math.atan2(y, x);
export const apply = ([a, b, c, d]: Quad, [x, y]: Pt): Pt => [a * x + b * y, c * x + d * y];
/** 收進 [0, n) */
const wrap = (t: number, n: number) => ((t % n) + n) % n;
/** 兩個方向差多少，收進 (−π, π] */
export const turn = (from: number, to: number): number => Math.PI - wrap(Math.PI - (to - from), TURN);
/** 只看是不是同一條線（頭尾不計）差多少，收進 (−π/2, π/2] */
export const slant = (from: number, to: number): number => Math.PI / 2 - wrap(Math.PI / 2 - (to - from), Math.PI);

/** 2×2 的實特徵向量。沒有就是空的；倍率大的（看絕對值）排前面 */
export function lines([a, b, c, d]: Quad): Line[] {
  const half = (a + d) / 2;
  const disc = half * half - (a * d - b * c);
  if (disc < -1e-12) return [];
  const root = Math.sqrt(Math.max(disc, 0));
  const ks = root < 1e-9 ? [half] : [half + root, half - root];
  return ks
    .map((k): Line => {
      // (A − kI)v = 0 的兩列都可以拿來解，挑比較不會變成 0 的那一列
      const [p, q]: Pt[] = [[b, k - a], [k - d, c]];
      const v = Math.hypot(...p) > Math.hypot(...q) ? p : q;
      return { t: wrap(angle(v), Math.PI), k };
    })
    .sort((x, y) => Math.abs(y.k) - Math.abs(x.k));
}

const clock = (kind: Kind, name: string, m: Quad): Clock => ({ kind, name, m, lines: lines(m) });

export const CLOCKS: Clock[] = [
  clock('twin', '雙鈴鐘', [2, 1, 1, 2]),
  clock('cuckoo', '咕咕鐘', [1, 2, 1, 0]),
  clock('pocket', '懷錶', [1, 1, 0, 1]),
  clock('square', '方鐘', [2, -1, 1, 1]),
];

/** 靠到這麼近就喀一聲卡住，大約 3.5 度 */
export const REACH = 0.062;

/** 藍針轉到 t，吸到最近的線；沒有就照原樣。回傳卡在第幾條 */
export function settle(t: number, list: readonly Line[], reach = REACH): { t: number; on: number } {
  let on = -1;
  let best = reach;
  list.forEach((l, n) => {
    const d = Math.abs(slant(t, l.t));
    if (d < best) [best, on] = [d, n];
  });
  return { t: on < 0 ? t : t + slant(t, list[on].t), on };
}

/** 從 from 一下子撥到 to（走近的那邊），中間掃過第幾條 */
export function swept(from: number, to: number, list: readonly Line[]): number[] {
  const all = turn(from, to);
  return list.flatMap((l, n) => {
    const first = all >= 0 ? wrap(l.t - from, Math.PI) : wrap(from - l.t, Math.PI);
    return first <= Math.abs(all) ? [n] : [];
  });
}

/* ------------------------------------------------ 轉過哪些地方 */

/** 一圈分成這麼多格，記轉過沒 */
export const BINS = 120;
export type Seen = Uint8Array;
export const unseen = (): Seen => new Uint8Array(BINS);
const bin = (t: number) => Math.floor((wrap(t, TURN) / TURN) * BINS + 1e-9) % BINS;

export function visit(seen: Seen, from: number, to: number): void {
  const all = turn(from, to);
  const n = Math.max(Math.ceil((Math.abs(all) / TURN) * BINS * 2), 1);
  for (let i = 0; i <= n; i++) seen[bin(from + (all * i) / n)] = 1;
}

/** v 和 −v 是同一條線，所以轉半圈就算看完了；兩段四分之一圈湊起來也行 */
export function covered(seen: Seen): number {
  let n = 0;
  for (let i = 0; i < BINS / 2; i++) if (seen[i] || seen[i + BINS / 2]) n++;
  return n / (BINS / 2);
}

/** 按下「找完了」：還沒看完、還有漏的、都對 */
export function judge(c: Clock, found: ReadonlySet<number>, seen: Seen): 'early' | 'missing' | 'right' {
  if (found.size < c.lines.length) return covered(seen) < 0.97 ? 'early' : 'missing';
  return covered(seen) < 0.97 ? 'early' : 'right';
}

/* ------------------------------------------------ 追 */

/** 把藍針撥到紅針那裡。剛好在線上的不能因為小數誤差跑掉 */
export function chase(m: Quad, t: number, list: readonly Line[] = lines(m)): number {
  const here = settle(t, list, 1e-7);
  if (here.on >= 0) return list[here.on].k < 0 ? here.t + Math.PI : here.t;
  return t + turn(t, angle(apply(m, unit(t))));
}

/** 藍針拆成沿著兩條線的兩半 */
export function split(list: readonly Line[], v: Pt): [Pt, Pt] | null {
  if (list.length < 2) return null;
  const [e, f] = list.map((l) => unit(l.t));
  const det = e[0] * f[1] - e[1] * f[0];
  const a = (v[0] * f[1] - v[1] * f[0]) / det;
  const b = (e[0] * v[1] - e[1] * v[0]) / det;
  return [[e[0] * a, e[1] * a], [f[0] * b, f[1] * b]];
}
