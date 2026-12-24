import type { FoodId } from '../dot/taste';
import { drawDish, PLASTIC } from '../dot/tasteDraw';
import { PENS, type Pt } from '../paper/pen';
import { pencil } from '../waveform/draw';
import { FACE } from './face';
import { rot, squares } from './maths';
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

/** 一桌小吃：箭頭指個方向，三角板從外面推進來，先碰到誰誰就第一名 */
const MENU: readonly [FoodId, Pt][] = [
  ['tanghulu', [-3.5, 0.5]], ['boba', [-2.3, 2.6]], ['oyster', [0, 1.9]], ['tofu', [2.3, 2.7]],
  ['chicken', [3.5, 0.7]], ['egg', [1.7, -1.1]], ['melon', [-1.6, -1.2]],
];
const PLATE = 0.66;
const dot: Figure = {
  view: { x: [-4.7, 4.7], y: [-2, 3.9] },
  seconds: 8,
  rest: (k) => rot([1.7, 0], 0.1 + 2.7 * k),
  draw(p, _k, at) {
    p.grid('square');
    const t = Math.atan2(at[1], at[0]);
    const go = (a: number, b: number): Pt => rot([a, b], t);
    const cast = ([x, y]: Pt) => x * Math.cos(t) + y * Math.sin(t);
    const first = MENU.reduce((a, b) => (cast(b[1]) > cast(a[1]) ? b : a));
    // 最外面的那一盤換人的瞬間，兩盤一樣遠，所以板子不會跳
    const far = cast(first[1]);
    const r = PLATE * p.ux;
    for (const [id, spot] of MENU) if (id !== first[0]) drawDish(p, id, p.px(spot), r);
    p.line([0, 0], go(far, 0), { pen: 'red', width: r * 0.55, alpha: 0.32, wobble: 0.2, taper: 0, seed: 4 });
    p.line(first[1], go(far, 0), { pen: 'red', dash: [5, 4], width: 1.6, seed: 5 });
    drawDish(p, first[0], p.px(first[1]), r, 1.2);
    p.circle(first[1], PLATE * 1.24, { pen: 'red', width: 2.4, seed: 6 });
    const { g } = p;
    const [edge, half, band] = [far + PLATE * 1.24, 4.2, 0.85];
    const inner = half - band * (1 + Math.SQRT2);
    const shape = (x: number, h: number) => [go(x, h), go(x + h, 0), go(x, -h)].forEach((v, i) => (i ? g.lineTo(...p.px(v)) : g.moveTo(...p.px(v))));
    g.save();
    g.lineJoin = 'round';
    g.fillStyle = g.strokeStyle = PLASTIC;
    g.beginPath();
    shape(edge, half);
    g.closePath();
    shape(edge + band, inner);
    g.closePath();
    g.globalAlpha = 0.24;
    g.fill('evenodd');
    g.globalAlpha = 0.85;
    g.lineWidth = 1.5;
    g.stroke();
    g.beginPath();
    for (let i = -7; i <= 7; i++) {
      g.moveTo(...p.px(go(edge, i / 2)));
      g.lineTo(...p.px(go(edge + (i % 2 ? 0.2 : 0.34), i / 2)));
    }
    g.lineWidth = 1;
    g.stroke();
    g.restore();
    p.arrow([0, 0], go(1.7, 0), { width: 3.4, head: 11, seed: 7 });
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
