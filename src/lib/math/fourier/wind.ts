/**
 * 怎麼從一張畫找出轉 k 圈的那個圓：描的時候，讓紙往反方向也轉 k 圈，再看墨水的重心在哪裡。
 * 轉速剛好一樣的那個圓被轉停了，其他的圓還在繞，繞整數圈的平均是 0。
 */
import { PENS, brush, grain, marker, write, type Pt } from '../paper/pen';
import type { Plot } from '../paper/plot';
import { drawCount, SPIN } from './draw';
import { runs, type Loop } from './path';

const TAU = 2 * Math.PI;

export interface Wound {
  points: Pt[];
  /** 重心。k 是整數的時候，正好就是 cₖ */
  mean: Pt;
}

/** 描的時候紙同時反向轉 k 圈（可以不是整數），畫出來長這樣。center 是原本的重心，先移到中間 */
export function wind({ points }: Loop, center: Pt, k: number): Wound {
  const n = points.length;
  let [sx, sy] = [0, 0];
  const out = points.map(([px, py], i): Pt => {
    const [x, y] = [px - center[0], py - center[1]];
    const a = (-TAU * k * i) / n;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const p: Pt = [x * c - y * s, x * s + y * c];
    sx += p[0];
    sy += p[1];
    return p;
  });
  return { points: out, mean: [sx / n, sy / n] };
}

export interface Axis {
  /** px：0 在哪、一格多寬、線的高度、柱子一格多高 */
  x: number;
  step: number;
  y: number;
  tall: number;
  most: number;
}

export function drawWind(p: Plot, loop: Loop, w: Wound, k: number, o: { axis: Axis; found: ReadonlyMap<number, number>; count: { x: number; y: number; size: number }; note: string; glow?: string | null }): void {
  const { g } = p;
  const { axis, found, glow } = o;
  const r = Math.hypot(...w.mean);
  const side = Math.round(k) > 0 ? SPIN.left : SPIN.right;

  // 繞起來的筆跡
  const px = w.points.map((v) => p.px(v));
  if (glow === 'points') marker(g, px, 9);
  for (const [a, b] of runs(loop.down)) if (b > a) brush(g, px.slice(a, b + 1), 'ink', { width: 2.4, wobble: 0.4, seed: 4 });
  // 轉整數圈才會接回起點
  if (loop.down.every(Boolean) && Math.abs(k - Math.round(k)) < 0.01) brush(g, [px[px.length - 1], px[0]], 'ink', { width: 2.4, wobble: 0 });

  // 重心到中心：就是那個圓
  const o0 = p.px([0, 0]);
  const m = p.px(w.mean);
  const R = r * p.ux;
  if (R > 3) {
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.1;
    g.fillStyle = side.wash;
    g.beginPath();
    g.arc(...o0, R, 0, TAU);
    g.fill();
    g.restore();
    g.save();
    g.strokeStyle = grain(g, side.line);
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(...o0, R, 0, TAU);
    g.stroke();
    g.restore();
    if (glow === 'mean') marker(g, [o0, m], 13);
    brush(g, [o0, m], 'ink', { width: 4, wobble: 0.3, taper: 0.1 });
  }
  g.save();
  g.fillStyle = PENS.ink.color;
  g.beginPath();
  g.arc(...o0, 4, 0, TAU);
  g.fill();
  if (glow === 'mean') marker(g, [m, [m[0] + 1, m[1]]], 34);
  g.fillStyle = PENS.red.color;
  g.strokeStyle = '#fbfcfe';
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(...m, 8, 0, TAU);
  g.stroke();
  g.fill();
  g.restore();
  // 寫在外側，才不會壓到那根箭頭
  const left = w.mean[0] < -0.05;
  write(g, '重心', m[0] + (left ? -15 : 15), m[1] - 4, { size: 20, pen: 'red', align: left ? 'right' : 'left' });

  // 量過的每一種轉速
  const X = (v: number) => axis.x + v * axis.step;
  if (glow === 'turn') marker(g, [[X(0), axis.y], [X(k), axis.y]], 13);
  brush(g, [[X(-axis.most) - 14, axis.y], [X(axis.most) + 14, axis.y]], 'pencil', { width: 1.6, seed: 90 });
  for (let v = -axis.most; v <= axis.most; v++) {
    const tall = (found.get(v) ?? 0) * axis.tall;
    const { line } = v > 0 ? SPIN.left : SPIN.right;
    if (found.has(v)) {
      brush(g, [[X(v), axis.y], [X(v), axis.y - Math.max(tall, 2)]], 'ink', { color: v ? line : PENS.pencil.color, width: Math.min(axis.step * 0.34, 9), taper: 0.1, seed: 40 + v });
    } else brush(g, [[X(v), axis.y - 4], [X(v), axis.y + 4]], 'pencil', { width: 1.4, seed: 40 + v });
    if (v % (axis.step < 24 ? 5 : 2) === 0) write(g, String(v).replace('-', '−'), X(v), axis.y + 34, { size: 16, pen: 'pencil', align: 'center' });
  }

  const turns = Math.round(k);
  drawCount(g, Math.abs(turns), '圈', o.count, { before: !turns ? '紙轉了' : turns < 0 ? '紙逆時針' : '紙順時針', note: o.note });
}
