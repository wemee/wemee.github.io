/**
 * 只用圓規和沒有刻度的直尺：哪些正多邊形畫得出來，和正十七邊形怎麼畫。
 * 單位圓，圓心 (0, 0)，y 往上。
 */
import { factors } from '../numbers';
import { LINE } from './numbers';

/** 已知的費馬質數。哪天多了第六個，畫得出來的名單就會變長 */
export const KNOWN: readonly number[] = LINE.slice(0, 5);

export interface Part {
  p: number;
  /** ok：2，或第一次出現的費馬質數　twice：費馬質數，但重複了　no：別的質數 */
  why: 'ok' | 'twice' | 'no';
}

/** 把邊數拆開，每一塊說得出行不行 */
export const parts = (n: number): Part[] => factors(n).map((p, i, all) => ({
  p, why: p === 2 ? 'ok' : !KNOWN.includes(p) ? 'no' : all.indexOf(p) < i ? 'twice' : 'ok',
}));

/** 高斯：每一塊都行才畫得出來。畫不出來那一半是 Wantzel 1837 年證明的 */
export const canDraw = (n: number): boolean => n > 2 && parts(n).every((x) => x.why === 'ok');

export type P = readonly [number, number];
/** 第 i 個頂點，A 是第 0 個 */
export const corner = (n: number, i: number): P => [Math.cos((Math.PI * 2 * i) / n), Math.sin((Math.PI * 2 * i) / n)];

export type Mark =
  | { kind: 'line'; a: P; b: P }
  /** 圓規從 from 轉到 to（弧度，逆時針） */
  | { kind: 'arc'; c: P; r: number; from: number; to: number }
  | { kind: 'dot'; at: P; name: string };

export interface Step { say: string; marks: Mark[] }

const TAU = Math.PI * 2;

/** Richmond（1893）的畫法。每一步都只用到前面已經畫好的點 */
export function seventeen() {
  const O: P = [0, 0], A: P = [1, 0], B: P = [0, 1], J: P = [0, 0.25];
  const whole = Math.atan2(1, 0.25); // 角 OJA
  const E: P = [0.25 * Math.tan(whole / 4), 0];
  const F: P = [0.25 * Math.tan(whole / 4 - Math.PI / 4), 0];
  // 以 AF 為直徑的圓
  const M: P = [(1 + F[0]) / 2, 0], m = (1 - F[0]) / 2;
  const K: P = [0, Math.sqrt(m * m - M[0] * M[0])];
  const reach = Math.hypot(K[0] - E[0], K[1] - E[1]);
  const N3: P = [E[0] + reach, 0], N5: P = [E[0] - reach, 0];
  const up = (x: number): P => [x, Math.sqrt(1 - x * x)];
  const P3 = up(N3[0]), P5 = up(N5[0]);
  /** 圓規張成 A 到 P3，一次跨三個頂點 */
  const span = Math.hypot(P3[0] - 1, P3[1]);

  const line = (a: P, b: P): Mark => ({ kind: 'line', a, b });
  const ring = (c: P, r: number, from = 0, to = TAU): Mark => ({ kind: 'arc', c, r, from, to });
  const dot = (at: P, name: string): Mark => ({ kind: 'dot', at, name });
  /** 從 J 畫一條線，穿過橫線一點點 */
  const ray = (to: P): Mark => line(J, [to[0] * 1.12, J[1] - J[1] * 1.12]);

  const steps: Step[] = [
    { say: '一個圓，兩條垂直的線。', marks: [ring(O, 1), line([-1, 0], A), line([0, -1], B), dot(A, 'A')] },
    { say: '往上四分之一，點一個 J。', marks: [dot(J, 'J'), line(J, A)] },
    { say: '把 J 的角切一半，再切一半，得到 E。', marks: [ray([0.25 * Math.tan(whole / 2), 0]), ray(E), dot(E, 'E')] },
    { say: '從 E 那條線轉 45°，得到 F。', marks: [ray(F), dot(F, 'F')] },
    { say: '用 A 到 F 當直徑畫圓，碰到直線的地方是 K。', marks: [ring(M, m), dot(K, 'K')] },
    { say: '圓規插在 E，張到 K，畫圓。', marks: [ring(E, reach, Math.PI / 2, Math.PI / 2 + TAU), dot(N3, ''), dot(N5, '')] },
    { say: '從那兩個交點往上，就是第 3 和第 5 個角。', marks: [line(N3, P3), line(N5, P5), dot(P3, '3'), dot(P5, '5')] },
  ];
  return { steps, A, E, F, J, K, N3, N5, P3, P5, span };
}

/** 圓規一次跨三個角，走 17 步：3 和 17 沒有公因數，所以三圈剛好每個角都踩到一次 */
export const WALK: readonly number[] = Array.from({ length: 18 }, (_, i) => (i * 3) % 17);
