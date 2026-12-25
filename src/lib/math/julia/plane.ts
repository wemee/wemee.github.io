/**
 * z → z² + c 的算式，沒有畫面。
 *
 * 全部用同一把尺：ν（nu），逃逸時間補成小數。ν 越大越晚逃走、越靠近那張圖；逃不掉的是 Infinity。
 * 位勢 G(z) = log(BAILOUT)·2^(−ν)，所以「位勢少一半」就是「ν 加一」。
 */

export interface C {
  x: number;
  y: number;
}

/** 走到多遠才算逃走。取大一點，ν 的小數部分才平滑；著色器用同一個 */
export const BAILOUT = 128;
const FAR = BAILOUT * BAILOUT;
const LOG2_LOG_BAILOUT = Math.log2(Math.log(BAILOUT));

/** 逃走那一步的長度平方與步數 → ν */
export const smooth = (steps: number, length2: number): number => steps - Math.log2(Math.log(length2) / 2) + LOG2_LOG_BAILOUT;

/** 從 z 出發，幾步逃走。limit 步內沒逃就當它逃不掉 */
export function escape(z: C, c: C, limit: number): number {
  let { x, y } = z;
  for (let n = 0; n < limit; n++) {
    const l = x * x + y * y;
    if (l > FAR) return smooth(n, l);
    const next = x * x - y * y + c.x;
    y = 2 * x * y + c.y;
    x = next;
  }
  return Infinity;
}

/** 主心形裡面有公式可以直接說「在」：|1 − √(1 − 4c)| < 1 */
export function inCardioid({ x, y }: C): boolean {
  const q = (x - 0.25) ** 2 + y * y;
  return q * (q + x - 0.25) < 0.25 * y * y;
}
/** 左邊那顆圓：圓心 −1、半徑 1/4 */
export const inDisc = ({ x, y }: C): boolean => (x + 1) ** 2 + y * y < 0.0625;

/** 主心形的參數式。r = 1 是邊緣，小於 1 在裡面；r 剛好是不動點的乘數 */
export function cardioid(theta: number, r = 1): C {
  const [a, b] = [r * Math.cos(theta), r * Math.sin(theta)];
  return { x: a / 2 - (a * a - b * b) / 4, y: b / 2 - (a * b) / 2 };
}

/** 一個 c 的命：0 逃不逃得掉，決定整張圖碎不碎 */
export type Fate =
  /** 碎的。nu 是 0 幾步逃走 */
  | { kind: 'dust'; nu: number }
  /** 連著的，裡面每一點最後都繞著 at 那一圈轉。pull 是乘數的長度，越小收得越快 */
  | { kind: 'whole'; period: number; at: C; pull: number }
  /** 連著，可是沒有裡面，整張圖只剩一根線（c = i、c = −2） */
  | { kind: 'thread' }
  /** 走了 PATIENCE 步還沒逃，也看不出在繞哪一圈：太靠近邊界，看不準 */
  | { kind: 'unsure' };

export const PATIENCE = 3000;
export const MAX_PERIOD = 64;

export function fateOf(c: C): Fate {
  // 主心形和左邊那顆圓有公式，靠近邊緣時收得很慢也不必猜
  if (inCardioid(c)) {
    const s = csqrt(1 - 4 * c.x, -4 * c.y);
    const at = { x: (1 - s.x) / 2, y: -s.y / 2 };
    return { kind: 'whole', period: 1, at, pull: 2 * Math.hypot(at.x, at.y) };
  }
  if (inDisc(c)) {
    const s = csqrt(-3 - 4 * c.x, -4 * c.y);
    return { kind: 'whole', period: 2, at: { x: (s.x - 1) / 2, y: s.y / 2 }, pull: 4 * Math.hypot(c.x + 1, c.y) };
  }

  let x = 0;
  let y = 0;
  for (let n = 0; n < PATIENCE; n++) {
    const l = x * x + y * y;
    if (l > FAR) return { kind: 'dust', nu: smooth(n, l) };
    const next = x * x - y * y + c.x;
    y = 2 * x * y + c.y;
    x = next;
  }
  // 走了這麼久還在，看它是不是繞著同一圈轉
  const at = { x, y };
  let pull = 1;
  for (let period = 1; period <= MAX_PERIOD; period++) {
    pull *= 2 * Math.hypot(x, y);
    const next = x * x - y * y + c.x;
    y = 2 * x * y + c.y;
    x = next;
    const gap = Math.hypot(x - at.x, y - at.y);
    if (gap < 1e-7) return pull < 1 ? { kind: 'whole', period, at, pull } : gap === 0 ? { kind: 'thread' } : { kind: 'unsure' };
  }
  return { kind: 'unsure' };
}

function csqrt(a: number, b: number): C {
  const r = Math.hypot(a, b);
  const x = Math.sqrt((r + a) / 2);
  return { x, y: Math.sign(b || 1) * Math.sqrt(Math.max(r - a, 0) / 2) };
}
