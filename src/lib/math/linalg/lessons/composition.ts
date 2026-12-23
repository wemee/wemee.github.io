/**
 * 矩陣組合這一課的規則：章怎麼蓋、怎麼黏、三題怎麼改。純計算，畫法在 stampDraw.ts、giraffe.ts。
 * 章認的是紙的方向，不是長頸鹿的方向：每蓋一顆，新的矩陣乘在左邊。
 */
import { act, after, I, mix, same, type Mat } from './mat';

export interface Op {
  id: string;
  /** 刻的字。黏過的照算式寫：後蓋的在左邊 */
  name: string;
  m: Mat;
  /** 蓋到一半的樣子，k 0～1（彈過頭會大於 1） */
  at(k: number): Mat;
}

const Q = Math.PI / 2;
export const TURN: Op = {
  id: 'turn',
  name: '轉',
  // 寫死整數：cos 90° 算出來是 6e-17，會在畫面上變成 −0
  m: [[0, 1], [-1, 0]],
  at: (k) => [[Math.cos(Q * k), Math.sin(Q * k)], [-Math.sin(Q * k), Math.cos(Q * k)]],
};
export const PRESS: Op = { id: 'press', name: '壓', m: [[1, 0], [0, 0.5]], at: (k) => [[1, 0], [0, 1 - k / 2]] };
export const FLIP: Op = { id: 'flip', name: '翻', m: [[-1, 0], [0, 1]], at: (k) => [[1 - 2 * k, 0], [0, 1]] };
export const BASIC: readonly Op[] = [TURN, PRESS, FLIP];

/** 一張紙最多蓋幾顆 */
export const MAX = 4;

/** seq 照蓋的先後排，第一顆在前面 */
export const total = (seq: readonly Op[]): Mat => seq.reduce<Mat>((m, op) => after(op.m, m), I);

/** 黏成一顆：矩陣先乘好，名字照算式的順序 */
export function glue(seq: readonly Op[]): Op {
  const m = total(seq);
  return { id: seq.map((s) => s.id).join('+'), name: [...seq].reverse().map((s) => s.name).join(''), m, at: (k) => mix(I, m, k) };
}

/** 脖子剩多長（原來是 1） */
export const neck = (m: Mat): number => Math.hypot(...act(m, [0, 1]));

const frac = (v: number) => ({ 1: '1', 0.5: '½', 0.25: '¼', 0.125: '⅛' })[v] ?? String(Number(v.toFixed(3)));
/** 兩種順序疊在一起，差在哪裡。blue 是這次，red 是剛才 */
export function compare(blue: Mat, red: Mat): string {
  if (same(blue, red)) return '一模一樣，紅的被蓋住了';
  const [a, b] = [neck(blue), neck(red)];
  return Math.abs(a - b) > 1e-6 ? `脖子：藍的 ${frac(a)}，紅的 ${frac(b)}` : '脖子一樣長，倒的方向不一樣';
}

/** 同樣幾顆章換個順序，結果沒變。同一顆蓋兩次不算 */
export function swappedForFree(before: readonly Op[], now: readonly Op[]): boolean {
  if (before.length !== now.length || now.length < 2) return false;
  if (before.every((op, n) => op.id === now[n].id)) return false;
  return same(total(before), total(now));
}

export interface Task {
  goal: Mat;
  ops: readonly Op[];
}
/** 前兩題有虛線，每顆章只准蓋一次；第三題自己找 */
export const TASKS: readonly Task[] = [
  { goal: total([TURN, PRESS]), ops: [TURN, PRESS] },
  { goal: total([FLIP, TURN, PRESS]), ops: [TURN, PRESS, FLIP] },
];

/** 章用完了還沒對上，老師說一句（照錯的地方講） */
export function hint(task: Task, m: Mat): string {
  if (same(m, task.goal)) return '';
  if (Math.abs(neck(m) - neck(task.goal)) > 1e-6) return '脖子短了。「壓」只壓上下，等牠躺平再壓。';
  return '脖子夠長，可是頭倒錯邊了。';
}
