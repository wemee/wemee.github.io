/**
 * 投影這一課的規則：一把從原點伸出去的尺、一根圖釘、一條橡皮筋。
 * 橡皮筋當成自然長度是 0 的彈簧，所以它停下來的地方就是投影，不必另外算。
 */
import type { Pt } from '../../paper/pen';

/** 尺轉了 t 弧度：沿著尺走 s、再離開尺 h，會到哪裡 */
export const onRuler = (t: number, s: number, h = 0): Pt => [s * Math.cos(t) - h * Math.sin(t), s * Math.sin(t) + h * Math.cos(t)];
/** 影子的長度：v 在尺上走到哪個刻度（有正負） */
export const along = (v: Pt, t: number) => v[0] * Math.cos(t) + v[1] * Math.sin(t);
/** 離尺多遠（尺的上面是正的） */
export const apart = (v: Pt, t: number) => v[1] * Math.cos(t) - v[0] * Math.sin(t);
/** 從圖釘到刻度 s 的橡皮筋多長 */
export const stretch = (v: Pt, t: number, s: number) => Math.hypot(along(v, t) - s, apart(v, t));

/** 一般的寫法：v 投影到 a 撐出來的線上 */
export function project(v: Pt, a: Pt): Pt {
  const k = (v[0] * a[0] + v[1] * a[1]) / (a[0] ** 2 + a[1] ** 2);
  return [a[0] * k, a[1] * k];
}

export interface Bead {
  at: number;
  speed: number;
}

const OMEGA = 2 * Math.PI * 2.1;
const DRAG = 0.21;

/**
 * 被橡皮筋拉著滑一步。橡皮筋的拉力沿著尺的分量是 k·(foot − at)，
 * 和圖釘離尺多遠無關，所以就是一個有阻力的簡諧振盪。
 */
export function slide(b: Bead, foot: number, dt: number): void {
  b.speed += (OMEGA * OMEGA * (foot - b.at) - 2 * DRAG * OMEGA * b.speed) * dt;
  b.at += b.speed * dt;
}

export const calm = (b: Bead, foot: number) => Math.abs(b.at - foot) < 0.02 && Math.abs(b.speed) < 0.2;

/* ------------------------------------------------ 三題 */

/** 第一題：橡皮筋斷了，用三角板找。尺和圖釘換一組，三角板搆不到圖釘，要用眼睛接上去 */
export const BLIND = { turn: 0.16, pin: [2.55, 4.75] as Pt, close: 0.13 };
/** 第二題：影子要剛好是 0，而且圖釘不能躲在原點旁邊 */
export const ZERO = { close: 0.1, far: 1 };
/** 第三題：影子都是 4 的三根圖釘。第一根給你 */
export const TWINS = { shadow: 4, height: 1.5, close: 0.1, apart: 0.7, need: 2 };

/** 這根圖釘算不算新的一根：影子要對，又不能和已經有的擠在一起 */
export function isTwin(v: Pt, t: number, others: readonly number[]): 'ok' | 'shadow' | 'same' {
  if (Math.abs(along(v, t) - TWINS.shadow) > TWINS.close) return 'shadow';
  return others.every((h) => Math.abs(apart(v, t) - h) >= TWINS.apart) ? 'ok' : 'same';
}
