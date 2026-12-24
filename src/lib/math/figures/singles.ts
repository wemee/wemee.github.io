import { PENS, type Pt } from '../paper/pen';
import { num } from '../paper/plot';
import { pencil } from '../waveform/draw';
import { FACE } from './face';
import { project, squares } from './maths';
import type { Figure } from './types';

/* 傅立葉：頭髮＋下巴剛好是一筆畫得完的圈 */
const outline = (() => {
  const loop = [...FACE[1].points, ...[...FACE[0].points].reverse()];
  // 等弧長取 128 點
  const len = [0];
  for (let i = 1; i <= loop.length; i++) {
    const [a, b] = [loop[i - 1], loop[i % loop.length]];
    len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return Array.from({ length: 128 }, (_, n): Pt => {
    const s = (n / 128) * len[loop.length];
    const i = len.findIndex((l) => l > s);
    const f = (s - len[i - 1]) / (len[i] - len[i - 1] || 1);
    const [a, b] = [loop[i - 1], loop[i % loop.length]];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  });
})();
const waves = (() => {
  const N = outline.length;
  const out: { f: number; re: number; im: number; r: number }[] = [];
  for (let f = -20; f <= 20; f++) {
    let [re, im] = [0, 0];
    outline.forEach(([x, y], n) => {
      const t = (-2 * Math.PI * f * n) / N;
      re += (x * Math.cos(t) - y * Math.sin(t)) / N;
      im += (x * Math.sin(t) + y * Math.cos(t)) / N;
    });
    out.push({ f, re, im, r: Math.hypot(re, im) });
  }
  return out.filter((w) => w.f).sort((a, b) => b.r - a.r);
})();
const tip = (k: number, n = waves.length, each?: (c: Pt, r: number, to: Pt) => void): Pt => {
  let at: Pt = [0, 0];
  for (const w of waves.slice(0, n)) {
    const t = 2 * Math.PI * w.f * k;
    const to: Pt = [at[0] + w.re * Math.cos(t) - w.im * Math.sin(t), at[1] + w.re * Math.sin(t) + w.im * Math.cos(t)];
    each?.(at, w.r, to);
    at = to;
  }
  return at;
};
/** 一串圓圈描出一張臉 */
const fourier: Figure = {
  view: { x: [-1.7, 1.7], y: [-1.06, 1.24] },
  seconds: 9,
  loop: 'again',
  draw(p, k) {
    p.grid('square', undefined, p.w < 220 ? 13 : 26);
    for (const s of FACE.slice(2)) p.curve(s.points, { pen: 'pencil', width: 1.6, alpha: 0.55, seed: 8 });
    const steps = Math.max(Math.ceil(k * 260), 2);
    p.curve(Array.from({ length: steps + 1 }, (_, i) => tip((i / steps) * k)), { width: 3, wobble: 0.3, seed: 2 });
    let i = 0;
    const at = tip(k, waves.length, (c, r, to) => {
      if (i++ < 9 && r * p.ux > 1.5) p.circle(c, r, { pen: 'pencil', width: 1.1, alpha: 0.75, wobble: 0.2, seed: i });
      p.line(c, to, { pen: 'red', width: Math.max(2.4 - i * 0.12, 0.9), wobble: 0, seed: i });
    });
    p.dot(at, { pen: 'red', r: 4.5 });
  },
};

/** 奇數枝鉛筆一枝一枝拉出來，上面那條波就越來越方 */
const waveform: Figure = {
  view: { x: [0, 1], y: [0, 1], free: true },
  seconds: 8,
  draw(p, k) {
    p.grid('square', undefined, p.w < 220 ? 13 : 26);
    const amp = Array.from({ length: 7 }, (_, i) => (i % 2 ? 0 : Math.min(Math.max(k * 4.4 - i / 2 + (i ? 0 : 1), 0), 1) / (i + 1)));
    const [mid, unit, cell] = [p.h * 0.27, p.h * 0.21, p.w * 0.62];
    const pts: Pt[] = [];
    for (let x = 0; x <= p.w; x += 2) pts.push([x, mid - unit * amp.reduce((s, a, i) => s + a * Math.sin((2 * Math.PI * (i + 1) * x) / cell), 0)]);
    p.ink(pts, { width: p.w < 220 ? 2.6 : 3.4, wobble: 0.3, taper: 0, seed: 3 });
    const col = p.w / 7;
    const base = p.h - 5;
    const w = Math.min(col * 0.48, 22);
    amp.forEach((a, i) => pencil(p.g, col * (i + 0.5), base - w * 1.5 - a * p.h * 0.32, base, w, { plain: true, shadow: p.w > 220 }));
    p.ink([[0, base], [p.w, base]], { width: 2, seed: 9 });
  },
};

/** 兩枝箭頭有多像 */
const dot: Figure = {
  view: { x: [-2.2, 3.4], y: [-0.9, 2.6] },
  seconds: 6,
  rest: (k) => [2.3 * Math.cos(0.3 + 2 * k), 2.3 * Math.sin(0.3 + 2 * k)],
  draw(p, _k, at) {
    p.grid('square');
    const b: Pt = [2.9, 0];
    const s = project(at, b);
    p.line(at, s, { pen: 'pencil', dash: [6, 6] });
    p.arrow([0, 0], b, { width: 3.2 });
    p.line([0, 0], s, { pen: 'red', width: 8, alpha: 0.75 });
    p.arrow([0, 0], at, { pen: 'red', width: 3.2 });
    p.angle([0, 0], b, at, { pen: 'pencil', r: 24 });
    const size = p.w < 220 ? 17 : 26;
    p.text(num(at[0] * b[0] + at[1] * b[1], 1), [0.4, -0.5], { pen: 'red', size });
  },
};

const TILES = squares(20, 12);
/** 用正方形鋪滿長方形，最後那一塊的邊長就是最大公因數 */
const gcdlcm: Figure = {
  view: { x: [-1.4, 21.4], y: [-1.4, 14.4] },
  seconds: 6,
  draw(p, k) {
    p.grid('square', undefined, 6);
    const n = Math.floor(k * (TILES.length + 0.999));
    TILES.slice(0, n).forEach(([x, y, s], i) => {
      const last = i >= TILES.length - 2;
      p.poly([[x, y], [x + s, y], [x + s, y + s], [x, y + s]], { pen: last ? 'red' : 'ink', fill: last ? PENS.red.color : PENS.ink.color, width: 2.4, seed: i * 4 });
      p.text(String(s), [x + s / 2, y + s / 2], { pen: last ? 'red' : 'ink', size: Math.min(s * p.ux * 0.55, 40), align: 'center' });
    });
    p.poly([[0, 0], [20, 0], [20, 12], [0, 12]], { pen: 'pencil', width: 2.4, seed: 3 });
    const size = p.w < 220 ? 13 : 19;
    p.text('20', [10, 13.1], { pen: 'pencil', size, align: 'center' });
    p.text('12', [-0.4, 6], { pen: 'pencil', size, align: 'right' });
  },
};

export const singles: Record<string, Figure> = { fourier, waveform, 'dot-product': dot, gcdlcm };
