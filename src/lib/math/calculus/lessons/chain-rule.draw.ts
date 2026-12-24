/** 第 2 課第一幕的畫：三顆咬在一起的齒輪、「接下來這一小步」的三片派、正字記號 */
import type { PenName, Pt } from '../../paper/pen';
import { num, type Plot, type View } from '../../paper/plot';
import { TAU, rho, type Moment, type Outline, type Train } from './chain-rule';

/** 示意的一小步：第一顆轉 10 度 */
export const STEP = TAU / 36;
/** 把手離第一顆的軸心多遠 */
export const CRANK = 1.42;
/** 拉環沒拉的時候離軸心多遠；拉的時候走的距離是邊緣的幾倍 */
export const RING = 1.3;
export const PULL = 2.2;

export interface Layout {
  /** 從第二顆看出去，第一顆、第三顆在哪個方向 */
  a: number;
  b: number;
  view: View;
  /** 圖的下面留多少 px：窄的紙算式寫在那裡 */
  bottom: number;
}
const deg = Math.PI / 180;
export const WIDE: Layout = { a: 205 * deg, b: 34 * deg, view: { x: [-5.15, 2.45], y: [-3.75, 2.1] }, bottom: 24 };
export const NARROW: Layout = { a: 236 * deg, b: 62 * deg, view: { x: [-3.85, 1.75], y: [-4.8, 2.3] }, bottom: 66 };

const PEN: readonly PenName[] = ['ink', 'pencil', 'red'];
const PARTS = ['dx', 'dy', 'dz'];

/** 三顆的軸心（第二顆在原點） */
export const hubs = (t: Train): readonly [Pt, Pt, Pt] => [
  [Math.cos(t.a) * t.d[0], Math.sin(t.a) * t.d[0]],
  [0, 0],
  [Math.cos(t.b) * t.d[1], Math.sin(t.b) * t.d[1]],
];
/** 三顆各轉了多少（畫面上逆時針是正的） */
export const turns = (m: Moment): readonly [number, number, number] => [-m.x, m.y, -m.z];

const spin = (o: Outline, [cx, cy]: Pt, t: number): Pt[] => {
  const [c, s] = [Math.cos(t), Math.sin(t)];
  return o.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
};
const polar = ([cx, cy]: Pt, t: number, r: number): Pt => [cx + Math.cos(t) * r, cy + Math.sin(t) * r];

/** 可以往外拉的那一瓣現在朝哪裡：挑離兩個咬合點最遠的，差不多遠就挑下面的（上面有算式） */
export function lobeAt(t: Train, y: number): number {
  const away = (v: number, w: number) => Math.abs(Math.atan2(Math.sin(v - w), Math.cos(v - w)));
  let best = y;
  let far = -1;
  for (let i = 0; i < 3; i++) {
    const v = y + (i * TAU) / 3;
    const d = Math.min(away(v, t.a), away(v, t.b)) - (Math.sin(v) > 0 ? 0.5 : 0);
    if (d > far) [far, best] = [d, v];
  }
  return best;
}
export const crankAt = (t: Train, m: Moment): Pt => polar(hubs(t)[0], Math.PI / 2 - m.x, CRANK);

export interface TrainLook {
  /** 三片派有多明顯 0～1 */
  slices: number;
  /** 拉環的方向；不給就不畫 */
  pull?: number;
}

export function drawTrain(p: Plot, t: Train, y: number, look: TrainLook): void {
  const m = t.at(y);
  const at = hubs(t);
  const turn = turns(m);
  const pieces = t.outline.map((o, i) => spin(o, at[i], turn[i]));

  for (const [i, pts] of pieces.entries()) {
    p.fillPx(pts.map((v) => p.px(v)), PEN[i], { alpha: i === 1 ? 0.42 : 0.4, seed: 3 + i });
    p.curve(pts, { pen: PEN[i], width: i === 1 ? 2.6 : 3, wobble: 0.35, seed: 11 + i, taper: 0 });
  }

  // 軸心連線：咬合點把它切成兩段，兩段的比就是這一刻的倍率
  for (const [i, j] of [[0, 1], [1, 2]] as const) {
    const [A, B] = [at[i], at[j]];
    const k = m.r[i * 2] / (m.r[i * 2] + m.r[i * 2 + 1]);
    const touch: Pt = [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k];
    p.line(A, touch, { pen: 'print', color: '#46639a', width: 1.6, dash: [5, 5] });
    p.line(touch, B, { pen: 'print', color: '#46639a', width: 1.6, dash: [5, 5] });
    p.dot(touch, { pen: 'red', r: 4 });
  }

  if (look.slices > 0.01) {
    const sweep = [STEP, STEP * m.fy, STEP * m.fy * m.gz];
    const reach = [1.62, 0.8, 0.92];
    for (let i = 0; i < 3; i++) {
      const dir = i === 1 ? 1 : -1;
      // 從哪裡開始掃：避開咬合點和字
      const from = [2.55, -0.5, 1.9][i];
      const size = Math.min(sweep[i], TAU * 0.98);
      const n = Math.max(Math.ceil(size * 14), 3);
      const arc = Array.from({ length: n + 1 }, (_, k) => polar(at[i], from + (dir * size * k) / n, reach[i]));
      p.poly([at[i], ...arc], { fill: PEN[i === 1 ? 0 : i], stroke: false, part: PARTS[i], alpha: 1.5 * look.slices, seed: 30 + i });
      p.line(at[i], arc[0], { pen: PEN[i], width: 2, alpha: look.slices, seed: 33 + i });
      p.line(at[i], arc[n], { pen: PEN[i], width: 2, alpha: look.slices, seed: 36 + i });
      // 紙小的時候齒輪縮了字沒縮：第三個字要在紅箭頭外面
      const tag = [polar(at[0], from - size - 0.16, 1.32), polar(at[1], from - 0.42, 0.62), polar(at[2], from - size / 2, Math.max(1.22, 0.98 + 18 / p.ux))][i];
      p.text(`${num((size / TAU) * 360, 0)}°`, tag, { pen: PEN[i], size: i === 2 && p.ux > 40 ? 24 : 20, align: 'center', alpha: look.slices });
    }
  }

  // 每一顆身上一道記號，看得出轉了幾圈
  p.line(polar(at[0], Math.PI / 2 + turn[0], 0.2), polar(at[0], Math.PI / 2 + turn[0], CRANK - 0.13), { width: 5, seed: 40, taper: 0 });
  p.line(polar(at[1], Math.PI / 2 + turn[1], 0.16), polar(at[1], Math.PI / 2 + turn[1], rho(Math.PI / 2, t.bend) - 0.2), { pen: 'pencil', width: 4, seed: 41, taper: 0 });
  p.arrow(polar(at[2], Math.PI / 2 + turn[2], 0.1), polar(at[2], Math.PI / 2 + turn[2], 0.98), { pen: 'red', width: 4.5, head: 14, seed: 42 });
  for (const [i, r] of [0.2, 0.15, 0.1].entries()) {
    p.circle(at[i], r, { pen: PEN[i], width: 2.6, fill: '#fbfcfe', seed: 44 + i });
    p.dot(at[i], { pen: PEN[i], r: 3 });
  }
  // 把手：黃色圓底墊在畫布下面，挖洞露出來
  const [hx, hy] = p.px(crankAt(t, m));
  socket(p, [hx, hy], 15, 'ink');

  if (look.pull !== undefined) {
    const rim = 1 + t.bend;
    const ring = p.px(polar(at[1], look.pull, RING + PULL * t.bend));
    p.ink([p.px(polar(at[1], look.pull, rim + 0.02)), ring], { pen: 'pencil', width: 2.4, seed: 50, taper: 0 });
    socket(p, ring, 13, 'pencil');
  }
}
export const pullAt = (t: Train, dir: number): Pt => polar([0, 0], dir, RING + PULL * t.bend);

function socket(p: Plot, [x, y]: Pt, r: number, pen: PenName): void {
  const { g } = p;
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.restore();
  p.ink(Array.from({ length: 25 }, (_, i): Pt => [x + Math.cos((i / 24) * 6.4) * r, y + Math.sin((i / 24) * 6.4) * r]), { pen, width: 2.6, seed: 52, taper: 0 });
}

/* ------------------------------------------------ 正字記號 */

/** 正：橫、豎、短橫、短豎、長橫。座標 0～1，y 往下 */
const STROKES: readonly (readonly [Pt, Pt])[] = [
  [[0.1, 0.08], [0.9, 0.06]],
  [[0.52, 0.08], [0.52, 0.94]],
  [[0.52, 0.48], [0.86, 0.46]],
  [[0.22, 0.42], [0.22, 0.94]],
  [[0, 0.95], [1, 0.93]],
];

/** 一個正字連同後面的空隙，是字高的幾倍；最多寫到 6 個正 */
const EACH = 1.28;
export const TALLY_WIDE = 6 * EACH - 0.28;

/** 正字寫在哪。寬的版面在右下角的空白，字跟著齒輪一起縮，紙窄了也不會疊到第一顆的齒 */
export function tallyAt(p: Plot, layout: Layout): { left: number; top: number; size: number; gap: number } {
  if (layout === NARROW) {
    // 很小的手機：第二顆也在右上角，正字要再小一點、往上靠
    const size = Math.min(p.h / 31, 15);
    return { left: Math.min(p.w / 20, 20), top: 52 + size * 2, size, gap: size * 1.66 };
  }
  const size = Math.min(Math.max(p.ux * 0.25, 17), 34);
  return { left: p.w - p.covered - 30 - TALLY_WIDE * size, top: p.h - 5.9 * size, size, gap: size * 1.66 };
}

/** 畫 count 筆；小數是正在寫的那一筆 */
export function drawTally(p: Plot, [x, y]: Pt, size: number, count: number, pen: PenName): void {
  for (let i = 0; i < Math.ceil(count); i++) {
    const [a, b] = STROKES[i % 5];
    const k = Math.min(count - i, 1);
    const ox = x + Math.floor(i / 5) * size * EACH;
    const at = ([u, v]: Pt): Pt => [ox + u * size, y + v * size];
    const [A, B] = [at(a), at(b)];
    p.ink([A, [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k]], { pen, width: 3.2, seed: 70 + i, wobble: 0.6 });
  }
}
