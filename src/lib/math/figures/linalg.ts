import { drawCase, drawHand, drawSpring } from '../linalg/lessons/eigenDraw';
import { drawFace, FACE } from './face';
import type { Pt } from '../paper/pen';
import { num, type Plot } from '../paper/plot';
import { layers, project, type Mat2, mul, rot } from './maths';
import type { Figure } from './types';

const W = 1.8;

/** 被兩支基底拉過的格子 */
export function lattice(p: Plot, i: Pt, j: Pt, { color = '#8fb0dc', n = 9, at = [0, 0] as Pt, width = 1.2 } = {}): void {
  const { g } = p;
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  for (let k = -n; k <= n; k++) {
    for (const [a, b] of [[i, j], [j, i]]) {
      g.moveTo(...p.px([at[0] + a[0] * k - b[0] * n, at[1] + a[1] * k - b[1] * n]));
      g.lineTo(...p.px([at[0] + a[0] * k + b[0] * n, at[1] + a[1] * k + b[1] * n]));
    }
  }
  g.stroke();
  g.restore();
}

/** 拖紅箭頭，整張格子和上面的臉一起歪 */
const transform: Figure = {
  view: { x: [-1.4, 3.4], y: [-0.6, 2.75] },
  seconds: 5,
  rest: (k) => [-0.35 + 1.3 * k, 1.05 + 0.25 * Math.sin(k * Math.PI)],
  draw(p, _k, at) {
    const i: Pt = [1.05, 0.12];
    const m = (v: Pt): Pt => [i[0] * v[0] + at[0] * v[1], i[1] * v[0] + at[1] * v[1]];
    lattice(p, i, at);
    drawFace(p, ([x, y]) => m([1.05 + x * 0.72, 0.98 + y * 0.72]), { width: W });
    p.arrow([0, 0], i, { pen: 'green', width: 3.6 });
    p.arrow([0, 0], at, { pen: 'red', width: 3.6 });
  },
};

/** 先轉再走、先走再轉，停的地方不一樣 */
const composition: Figure = {
  view: { x: [-1.2, 3.9], y: [-0.95, 3.6] },
  seconds: 5,
  draw(p, k) {
    p.grid('square');
    const a = Math.min(k * 2, 1);
    const b = Math.max(k * 2 - 1, 0);
    const place = (x: number, y: number, t: number) => ([u, v]: Pt): Pt => {
      const [c, s] = [Math.cos(t), Math.sin(t)];
      return [x + (u * c - v * s) * 0.8, y + (u * s + v * c) * 0.8];
    };
    const [ta, tb] = [(a * Math.PI) / 2, (b * Math.PI) / 2];
    drawFace(p, place(0, 0, 0), { pen: 'pencil', width: 1.1, alpha: 0.5 });
    if (b > 0) p.line([0, 0], [2.6 * b, 0], { pen: 'pencil', dash: [7, 6] });
    p.line([0, 0], [2.6 * a, 0], { pen: 'pencil', dash: [7, 6], alpha: 0.6 });
    if (b > 0) p.circle([0, 0], 2.6, { pen: 'pencil', from: 0, to: tb + 0.001, dash: [7, 6] });
    // 藍：先轉再走　紅：先走再轉
    drawFace(p, place(2.6 * b, 0, ta), { pen: 'ink', width: W });
    drawFace(p, place(2.6 * a * Math.cos(tb), 2.6 * a * Math.sin(tb), tb), { pen: 'red', width: W });
  },
};

/** 影子就是投影，光線就是誤差 */
const projection: Figure = {
  view: { x: [-1.6, 3.9], y: [-0.9, 2.7] },
  seconds: 5,
  rest: (k) => [0.4 + 2 * k, 2.3 - 0.55 * Math.sin(k * 3)],
  draw(p, _k, at) {
    p.grid('square');
    const d: Pt = [Math.cos(0.36), Math.sin(0.36)];
    const s = project(at, d);
    p.line([-3, -3 * Math.tan(0.36)], [6, 6 * Math.tan(0.36)], { pen: 'pencil', width: 2.4 });
    p.arrow([0, 0], s, { pen: 'ink', width: 5.5, head: 13 });
    p.line(at, s, { pen: 'red', dash: [8, 6], width: 2.6 });
    p.angle(s, at, [0, 0], { pen: 'red', r: 13, width: 2, tolerance: 0.05 });
    p.arrow([0, 0], at, { pen: 'ink', width: 2.6 });
    p.dot(at, { pen: 'red', r: 5 });
  },
};

/** 同一個點，兩個人唸出兩組數字 */
const basis: Figure = {
  view: { x: [-0.8, 6.2], y: [-0.5, 3.2] },
  seconds: 6,
  rest: (k) => [1.15 - 0.55 * k, 0.15 + 0.75 * k],
  draw(p, _k, at) {
    p.grid('square', '#b9cde8');
    const b2: Pt = [-0.45, 1.05];
    lattice(p, at, b2, { color: '#e58478', width: 1.4 });
    const v: Pt = [3, 2];
    const det = at[0] * b2[1] - at[1] * b2[0];
    const hers: Pt = [(v[0] * b2[1] - v[1] * b2[0]) / det, (at[0] * v[1] - at[1] * v[0]) / det];
    p.arrow([0, 0], at, { pen: 'red', width: 3 });
    p.arrow([0, 0], b2, { pen: 'red', width: 3 });
    p.dot(v, { r: 6.5 });
    // 小格放不下寫在右邊的，改成一組在點的上面、一組在下面
    const small = p.w < 220;
    const size = small ? 15 : 21;
    const where = small ? ({ align: 'center', dy: 17, size } as const) : ({ dx: 10, dy: size * 0.75, size } as const);
    p.text('(3, 2)', v, { ...where, dy: -where.dy });
    p.text(`(${num(hers[0], 1)}, ${num(hers[1], 1)})`, v, { ...where, pen: 'red' });
  },
};

const A: Mat2 = [2, 1, 1, 2];
/** 鬧鐘：撥藍針，紅針自己跟，疊在一起就響 */
const eigen: Figure = {
  view: { x: [-3.3, 3.3], y: [-2.05, 2.35] },
  seconds: 7,
  rest: (k) => rot([1, 0], -0.35 + k * 3),
  draw(p, k, at) {
    let t = Math.atan2(at[1], at[0]);
    // 靠近的時候卡住：這就是找到的感覺
    const near = [0.785398, 2.356194, -0.785398, -2.356194].find((e) => Math.abs(t - e) < 0.16);
    if (near !== undefined) t = near;
    const v = rot([1, 0], t);
    const o = p.px([0, 0]);
    const small = p.w < 260;
    if (near !== undefined) {
      const d = rot([5, 0], near);
      p.line([-d[0], -d[1]], d, { pen: 'red', width: small ? 1.4 : 2, seed: 5 });
    }
    drawCase(p.g, { x: o[0], y: o[1], r: p.ux, kind: 'twin', ring: near === undefined ? 0 : 1, time: k * 7, small });
    drawSpring(p.g, o, p.px(mul(A, v)), { unit: p.ux, width: small ? 1.8 : 3 });
    drawHand(p.g, o, p.px(v), { width: small ? 3.4 : 6 });
  },
};

/** 一塊一塊疊上去，疊幾塊就認得出是誰 */
const N = 26;
let stack: ReturnType<typeof layers> | undefined;
const svd: Figure = {
  view: { x: [-1.7, 2.1], y: [-1.05, 1.05] },
  seconds: 7,
  loop: 'again',
  draw(p, k) {
    p.grid('square');
    stack ??= layers(raster(), N);
    const count = Math.min(1 + Math.floor(k * k * 13), 12);
    const m = new Float64Array(N * N);
    for (let l = 0; l < count; l++) for (let i = 0; i < N * N; i++) m[i] += stack[l][i];
    const { g } = p;
    const [x0, y0] = p.px([-0.98, 0.98]);
    const cell = (1.96 * p.ux) / N;
    g.fillStyle = '#1f3a6e';
    for (let i = 0; i < N * N; i++) {
      // 每一格是一個墨點，越黑越大，像蓋出來的
      const v = Math.min(Math.max(m[i], 0), 1);
      if (v < 0.06) continue;
      g.beginPath();
      g.arc(x0 + ((i % N) + 0.5) * cell, y0 + (Math.floor(i / N) + 0.5) * cell, cell * 0.62 * Math.sqrt(v), 0, 7);
      g.fill();
    }
    const size = p.w < 220 ? 17 : 26;
    p.text(`${count} 塊`, [1.04, 0], { pen: 'red', size });
  },
};

/** 把塗鴉的臉畫成 26×26 的黑白格 */
function raster(): Float64Array {
  const m = new Float64Array(N * N);
  for (const { points } of FACE) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      for (let t = 0; t <= 1; t += 0.05) {
        const x = ((a[0] + (b[0] - a[0]) * t) / 1.2 + 1) * 0.5 * N;
        const y = (1 - (a[1] + (b[1] - a[1]) * t) / 1.2) * 0.5 * N;
        const c = Math.floor(y) * N + Math.floor(x);
        if (c >= 0 && c < N * N) m[c] = 1;
      }
    }
  }
  return m;
}

export const linalg: Record<string, Figure> = {
  'linalg-transform': transform,
  'linalg-composition': composition,
  'linalg-projection': projection,
  'linalg-change-of-basis': basis,
  'linalg-eigen': eigen,
  'linalg-svd': svd,
};
