/**
 * 投影第二幕的規則：一枝長鉛筆，每個點用一條只能直直拉的橡皮筋拴在上面。
 * 橡皮筋裡存的能量是長度的平方，所以鉛筆停下來的地方就是最小平方線，不是我們算好放上去的。
 */
import type { Pt } from '../../paper/pen';

/** 十三個點，大致往右上走，但沒有一條線穿得過去 */
export const DOTS: readonly Pt[] = [
  [0.7, 1.5], [1.3, 0.5], [1.9, 2.4], [2.7, 1.3], [3.3, 3.2], [4.1, 1.7], [4.8, 3.9],
  [5.5, 2.5], [6.2, 4.6], [6.9, 3.1], [7.7, 5.2], [8.4, 3.9], [9.1, 5.4],
];
/** 第二段剩下的三個點。挑到最後每個答案都是整數 */
export const THREE: readonly Pt[] = [[1, 1], [2, 5], [3, 3]];

/** 鉛筆：左右兩頭的高度與速度。兩頭的 x 不動 */
export interface Rod {
  x: readonly [number, number];
  y: [number, number];
  v: [number, number];
}

export const heightAt = (r: Rod, x: number) => r.y[0] + ((r.y[1] - r.y[0]) * (x - r.x[0])) / (r.x[1] - r.x[0]);

/** 誤差的平方和 */
export const bill = (dots: readonly Pt[], r: Rod) => dots.reduce((sum, [x, y]) => sum + (y - heightAt(r, x)) ** 2, 0);

/** 封閉解：最小平方線在兩頭的高度。只拿來對答案、判斷停了沒，鉛筆不是照著它走 */
export function best(dots: readonly Pt[], x: Rod['x']): [number, number] {
  const n = dots.length;
  const mx = dots.reduce((s, d) => s + d[0], 0) / n;
  const my = dots.reduce((s, d) => s + d[1], 0) / n;
  const m = dots.reduce((s, d) => s + (d[0] - mx) * (d[1] - my), 0) / dots.reduce((s, d) => s + (d[0] - mx) ** 2, 0);
  return [my + m * (x[0] - mx), my + m * (x[1] - mx)];
}

const PULL = 560;
const DRAG = 4.6;

/** 所有橡皮筋一起拉一步。hold 是被手拿著、不准動的那一頭 */
export function swing(dots: readonly Pt[], r: Rod, dt: number, hold: number | null = null): void {
  const force = [0, 0];
  for (const [x, y] of dots) {
    const t = (x - r.x[0]) / (r.x[1] - r.x[0]);
    const pull = y - heightAt(r, x);
    force[0] += pull * (1 - t);
    force[1] += pull * t;
  }
  for (const i of [0, 1] as const) {
    if (i === hold) {
      r.v[i] = 0;
      continue;
    }
    r.v[i] += ((PULL / dots.length) * force[i] - DRAG * r.v[i]) * dt;
    r.y[i] += r.v[i] * dt;
  }
}

/* ------------------------------------------------ 三個點的高度，當成空間裡的一個點 */

export type Vec3 = readonly [number, number, number];
export const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** 鉛筆怎麼擺都只能走在這張平面上。兩個方向：整枝抬高、右高左低（x 是 1、2、3，剛好互相垂直） */
export const LIFT: Vec3 = [1, 1, 1];
export const TILT: Vec3 = [-1, 0, 1];
/** 離開平面的方向 */
export const UP: Vec3 = [-1, 2, -1];
const FRAME = [unit(LIFT), unit(TILT), unit(UP)] as const;

/** 平面上「中間高度 m、斜率 k」的那枝鉛筆 */
export const onPlane = (m: number, k: number): Vec3 => [m - k, m, m + k];

export interface Camera {
  yaw: number;
  /** 俯角的 sin：1 是從正上方看，0 是貼著平面看 */
  tip: number;
  /** 畫在紙的哪裡、一個單位多大（數學單位） */
  at: Pt;
  scale: number;
}

/** 空間 → 紙。看著的中心是 (3, 3, 3) */
export function see(c: Camera, q: Vec3): Pt {
  const d: Vec3 = [q[0] - 3, q[1] - 3, q[2] - 3];
  const [a, b, h] = FRAME.map((f) => dot3(d, f));
  const [cos, sin] = [Math.cos(c.yaw), Math.sin(c.yaw)];
  const back = a * sin + b * cos;
  return [c.at[0] + c.scale * (a * cos - b * sin), c.at[1] + c.scale * (back * c.tip + h * Math.sqrt(1 - c.tip * c.tip))];
}

/** 紙上的位置 → 平面上的 [m, k]，拖影子的時候用 */
export function unsee(c: Camera, [x, y]: Pt): [number, number] {
  const across = (x - c.at[0]) / c.scale;
  const back = (y - c.at[1]) / c.scale / c.tip;
  const [cos, sin] = [Math.cos(c.yaw), Math.sin(c.yaw)];
  const a = across * cos + back * sin;
  const b = back * cos - across * sin;
  return [3 + a / Math.sqrt(3), b / Math.SQRT2];
}
