import { drawCandy } from '../linalg/lessons/basisDraw';
import { drawBand, drawPin } from '../linalg/lessons/projectionDraw';
import { PRESS, TURN } from '../linalg/lessons/composition';
import { drawCase, drawHand, drawSpring } from '../linalg/lessons/eigenDraw';
import { drawGiraffe } from '../linalg/lessons/giraffe';
import { after } from '../linalg/lessons/mat';
import { drawFace, FACE } from './face';
import type { Pt } from '../paper/pen';
import { num, textWidth, type Plot } from '../paper/plot';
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

/** 兩顆章換個順序蓋：先轉再壓脖子還在，先壓再轉脖子剩一半 */
const composition: Figure = {
  view: { x: [-1.95, 1.95], y: [-1.75, 1.75] },
  seconds: 5,
  loop: 'again',
  draw(p, k) {
    p.grid('square');
    const go = (from: number) => {
      const t = Math.min(Math.max((k - from) / 0.14, 0), 1);
      return t * t * (3 - 2 * t);
    };
    const [a, b] = [go(0.12), go(0.42)];
    const width = p.w < 220 ? 1.2 : 1.9;
    drawGiraffe(p, after(TURN.at(b), PRESS.at(a)), { pen: 'red', width });
    drawGiraffe(p, after(PRESS.at(b), TURN.at(a)), { pen: 'ink', width });
  },
};

/** 圖釘拖到哪，橡皮筋都拉到尺上最近的那一點，永遠是直角 */
const projection: Figure = {
  view: { x: [-1.6, 3.9], y: [-0.9, 2.7] },
  seconds: 5,
  rest: (k) => [0.4 + 2 * k, 2.3 - 0.55 * Math.sin(k * 3)],
  draw(p, _k, at) {
    p.grid('square');
    const { g } = p;
    const t = 0.36;
    const on = (x: number, y: number): Pt => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
    const s = project(at, on(1, 0));
    // 尺：上緣就是那條線
    const edge = [on(-4, 0), on(8, 0), on(8, -0.62), on(-4, -0.62)];
    g.fillStyle = '#dfe6f1';
    g.beginPath();
    edge.forEach((v) => g.lineTo(...p.px(v)));
    g.fill();
    for (let k = -8; k < 16; k++) p.line(on(k / 2, 0), on(k / 2, k % 2 ? -0.13 : -0.22), { pen: 'ink', width: 1, seed: 90 + k });
    p.line(edge[0], edge[1], { pen: 'ink', width: 1.6, seed: 80 });
    p.line(edge[3], edge[2], { pen: 'ink', width: 1.6, seed: 81 });
    p.angle(s, at, on(8, 0), { pen: 'red', r: 13, width: 2, tolerance: 0.05 });
    drawBand(p, at, s, 0, 0, { wide: 0.5 });
    p.dot(s, { r: 5 });
    drawPin(p, at, { r: 7.5 });
  },
};

/** 同一顆糖，兩個人唸出兩組數字 */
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
    drawCandy(p.g, ...p.px(v), p.w < 220 ? 7 : 10);
    const say = `(${num(hers[0], 1)}, ${num(hers[1], 1)})`;
    const size = p.w < 220 ? 15 : 21;
    // 右邊寫不下的，改成一組在糖的上面、一組在下面。看最寬的時候，才不會寫一寫跳過去
    const small = p.px(v)[0] + 25 + textWidth('(−8.8, −8.8)', size) > p.w;
    const where = small ? ({ align: 'center', dy: 21, size } as const) : ({ dx: 25, dy: size * 0.75, size } as const);
    p.text('(3, 2)', v, { ...where, dy: -where.dy });
    p.text(say, v, { ...where, pen: 'red' });
  },
};

const A: Mat2 = [2, 1, 1, 2];
/** 鬧鐘：撥藍針，紅針自己跟，疊在一起就響 */
const eigen: Figure = {
  view: { x: [-2.4, 2.4], y: [-1.95, 2.3] },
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
