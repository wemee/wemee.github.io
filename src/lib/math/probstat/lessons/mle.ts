/** 第 4 課的規則：帳篷、腳印、最大概似。純函式，不碰畫面 */

/** 圓頂＝常態分布，尖頂＝拉普拉斯分布 */
export type Roof = 'round' | 'sharp';

export interface Tent {
  /** 帳篷中間的柱子插在哪 */
  at: number;
  /** 帳篷多寬。圓頂是標準差 σ，尖頂是平均距離 b */
  width: number;
}

const ROOT = Math.sqrt(2 * Math.PI);

/** 帳篷在 x 那裡的高度，就是「帳篷搭在這裡的話，腳印落在 x 附近有多容易」。底下的面積永遠是 1 */
export function height(roof: Roof, x: number, { at, width }: Tent): number {
  return roof === 'round' ? Math.exp(-((x - at) ** 2) / (2 * width ** 2)) / (width * ROOT) : Math.exp(-Math.abs(x - at) / width) / (2 * width);
}

/** 帳篷頂多高，和反過來：頂這麼高的帳篷有多寬 */
export const peak = (roof: Roof, width: number): number => 1 / (width * (roof === 'round' ? ROOT : 2));
export const widthOf = (roof: Roof, top: number): number => peak(roof, 1) / top;

/** 每個腳印的意外：柱子到腳印的距離，圓頂要平方，尖頂不用 */
export const cost = (roof: Roof, x: number, at: number): number => (roof === 'round' ? (x - at) ** 2 : Math.abs(x - at));
export const totalCost = (roof: Roof, xs: readonly number[], at: number): number => xs.reduce((s, x) => s + cost(roof, x, at), 0);

/** 全部高度乘起來再取對數。直接乘會小到電腦存不下 */
export function logLike(roof: Roof, xs: readonly number[], { at, width }: Tent): number {
  const each = roof === 'round' ? 1 / (2 * width ** 2) : 1 / width;
  return xs.length * Math.log(peak(roof, width)) - totalCost(roof, xs, at) * each;
}

export const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** 最大概似的帳篷。圓頂：平均、和平均的那個正方形的邊長；尖頂：中位數、和平均距離 */
export function best(roof: Roof, xs: readonly number[]): Tent {
  const at = roof === 'round' ? mean(xs) : median(xs);
  const c = totalCost(roof, xs, at) / xs.length;
  return { at, width: roof === 'round' ? Math.sqrt(c) : c };
}

/** 跟最好的帳篷比，這個位置有幾成（概似比，0～1） */
export const versus = (roof: Roof, xs: readonly number[], tent: Tent): number => Math.exp(logLike(roof, xs, tent) - logLike(roof, xs, best(roof, xs)));

/* ---------------------------------------------- 換你：拖一個腳印，看帳篷走不走 */

/** 七個腳印原本在哪（步） */
export const FEET: readonly number[] = [3.1, 4.4, 5, 5.6, 6.3, 7.4, 8.9];
/** 一個腳印最多拖離原地幾步。拖到底能把圓帳篷拽走 1.5 步，不管是哪一個、往哪邊 */
export const PULL = 10.5;
/** 圓帳篷要被拽走幾步才算 */
export const TUG = 1;

/** 只有第 i 個腳印走開的時候，圓帳篷被它拽走幾步：平均只分到七分之一 */
export const tug = (i: number, to: number): number => Math.abs(to - FEET[i]) / FEET.length;

/** 換成尖帳篷以後「拖同樣遠」要拖去哪。一定往外，才不會跨過正中間那個人；
    正中間那個沒有外面，換同一邊最外面的來 */
export function rerun(i: number, to: number): { i: number; to: number } {
  const mid = FEET.length >> 1;
  const out = i === mid ? Math.sign(to - FEET[i]) : Math.sign(i - mid);
  const who = i !== mid ? i : out > 0 ? FEET.length - 1 : 0;
  return { i: who, to: FEET[who] + out * Math.abs(to - FEET[i]) };
}

/* ---------------------------------------------- 第二幕：帳篷沿著一條線走 */

export type Dot = readonly [number, number];
/** y = a + b x */
export interface Line {
  a: number;
  b: number;
}

export const miss = ([x, y]: Dot, { a, b }: Line): number => y - a - b * x;
export const squares = (dots: readonly Dot[], line: Line): number => dots.reduce((s, d) => s + miss(d, line) ** 2, 0);

/** 最小平方有公式，不用慢慢找 */
export function fit(dots: readonly Dot[]): Line {
  const mx = mean(dots.map((d) => d[0]));
  const my = mean(dots.map((d) => d[1]));
  const sxx = dots.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  const b = sxx ? dots.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / sxx : 0;
  return { a: my - b * mx, b };
}

/** 一整條線的對數概似：每個點都有自己的帳篷，柱子插在線上 */
export const lineLogLike = (dots: readonly Dot[], line: Line, width: number): number => dots.reduce((s, d) => s + Math.log(height('round', miss(d, line), { at: 0, width })), 0);
