import { PAPER, PENS, type Pt } from '../paper/pen';
import { num, type Plot } from '../paper/plot';
import { START, walk } from '../calculus/lessons/gradient';
import { clear, drawFog, drawHat, drawHatch, hatchAll, type Hatch } from '../calculus/lessons/gradient.draw';
import { BRANCHES } from '../calculus/lessons/taylor';
import { drawSloth } from '../calculus/lessons/taylor.draw';
import type { Figure } from './types';

const hill = (x: number) => 0.9 * Math.sin(1.15 * x + 0.4) + 0.28 * Math.sin(2.7 * x);

/** 再彎的線，放大夠多都是直的 */
const slope: Figure = {
  view: { x: [-3, 3], y: [-1.95, 2.5] },
  seconds: 7,
  draw(p, k) {
    const x0 = -2 + 4.1 * k;
    const c: Pt = [x0, hill(x0)];
    const R = 0.86;
    const zoom = 14;
    p.curve(hill, { width: 2.6, seed: 3 });
    const { g } = p;
    const [cx, cy] = p.px(c);
    g.save();
    g.beginPath();
    g.arc(cx, cy, R * p.ux, 0, 7);
    g.fillStyle = PAPER;
    g.fill();
    g.clip();
    p.curve((x) => c[1] + zoom * (hill(x0 + (x - x0) / zoom) - c[1]), { width: 5, seed: 3, from: x0 - R, to: x0 + R });
    g.restore();
    p.circle(c, R, { pen: 'pencil', width: 5 });
    const a = -0.85;
    p.line([c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R], [c[0] + Math.cos(a) * (R + 0.75), c[1] + Math.sin(a) * (R + 0.75)], { pen: 'pencil', width: 9 });
    const m = (hill(x0 + 1e-4) - hill(x0 - 1e-4)) / 2e-4;
    const size = p.w < 220 ? 16 : 24;
    p.text(num(m, 1), [c[0], c[1] + R], { pen: 'red', size, dy: -size * 0.7, align: 'center' });
  },
};

/** 咬在一起的齒輪：第一個轉 1 圈，最後一個轉 4 圈 */
function gear(p: Plot, c: Pt, teeth: number, turn: number, color: 'ink' | 'red' | 'pencil', seed: number): void {
  const r = teeth * 0.062;
  const pts: Pt[] = [];
  for (let i = 0; i < teeth; i++) {
    for (const [q, d] of [[-0.3, -0.09], [-0.16, 0.09], [0.16, 0.09], [0.3, -0.09]]) {
      const t = turn + ((i + q) / teeth) * 2 * Math.PI;
      pts.push([c[0] + Math.cos(t) * (r + d), c[1] + Math.sin(t) * (r + d)]);
    }
  }
  p.curve([...pts, pts[0]], { pen: color, width: 2.4, wobble: 0.4, seed });
  p.circle(c, 0.1, { pen: color, width: 2, seed });
  p.line([c[0] + Math.cos(turn) * 0.16, c[1] + Math.sin(turn) * 0.16], [c[0] + Math.cos(turn) * (r - 0.16), c[1] + Math.sin(turn) * (r - 0.16)], { pen: color, width: 4, seed });
}
const chain: Figure = {
  view: { x: [-1.7, 3.85], y: [-1.7, 1.7] },
  seconds: 9,
  draw(p, k) {
    const t = k * 2 * Math.PI;
    const [a, b, c] = [24, 12, 6];
    const u = 0.062;
    const ab = (a + b) * u;
    const bc = (b + c) * u;
    gear(p, [0, 0], a, -t, 'ink', 11);
    // 半個齒的相位差，齒才會咬進齒縫
    gear(p, [ab, 0], b, t * (a / b) + Math.PI * (1 + 1 / b), 'pencil', 12);
    gear(p, [ab + bc, 0], c, -t * (a / c) + Math.PI, 'red', 13);
    const size = p.w < 220 ? 15 : 23;
    p.text('×2', [ab / 2 + 0.75, 1.15], { pen: 'pencil', size, align: 'center' });
    p.text('×2', [ab + bc / 2 + 0.2, 1.15], { pen: 'pencil', size, align: 'center' });
    p.text('×4', [ab + bc, -0.95], { pen: 'red', size: size * 1.2, align: 'center' });
  },
};

const lake = (x: number) => 1.15 + 0.62 * Math.sin(1.5 * x + 0.5) + 0.2 * Math.sin(3.4 * x);
/** 切得越細，紙片越貼 */
const riemann: Figure = {
  view: { x: [-0.25, 5.25], y: [-0.35, 2.55] },
  seconds: 7,
  draw(p, k) {
    const n = Math.round(3 * 10 ** (k * 1.0));
    const w = 5 / n;
    for (let i = 0; i < n; i++) {
      const y = lake((i + 0.5) * w);
      const box: Pt[] = [[i * w, 0], [(i + 1) * w, 0], [(i + 1) * w, y], [i * w, y]];
      p.poly(box, { pen: 'red', fill: PENS.red.color, width: n > 14 ? 1.2 : 1.9, wobble: 0.5, seed: 50 + i });
    }
    p.line([-0.3, 0], [5.3, 0], { pen: 'pencil' });
    p.curve(lake, { from: 0, to: 5, width: 3, seed: 2 });
  },
};

const flow = (t: number) => 0.75 + 0.55 * Math.sin(2.1 * t) - 0.1 * t;
/** 水龍頭開多大，水箱就漲多快 */
const ftc: Figure = {
  view: { x: [-0.2, 5.6], y: [-0.35, 2.1] },
  seconds: 7,
  loop: 'again',
  draw(p, k) {
    const T = 3.4;
    const t = T * k;
    p.line([0, 0], [T + 0.15, 0], { pen: 'pencil' });
    p.area(flow, 0, t, { fill: PENS.ink.color, seed: 4 });
    p.curve(flow, { from: 0, to: T, pen: 'pencil', width: 1.4, alpha: 0.7, seed: 4 });
    if (t > 0.03) p.curve(flow, { from: 0, to: t, width: 3, seed: 4 });
    p.dot([t, flow(t)], { pen: 'red', r: 5 });
    // 積分用解析式算，水位才會和左邊塗的面積一模一樣
    const F = (x: number) => 0.75 * x + (0.55 / 2.1) * (1 - Math.cos(2.1 * x)) - 0.05 * x * x;
    const level = (F(t) / F(T)) * 1.55;
    const [a, b] = [4.05, 5.35];
    if (level > 0.02) {
      p.poly([[a, 0], [b, 0], [b, level], [a, level]], { fill: PENS.ink.color, stroke: false, seed: 7 });
      p.line([a, level], [b, level], { width: 2.8, seed: 8 });
    }
    p.poly([[a, 1.85], [a, 0], [b, 0], [b, 1.85]], { close: false, pen: 'pencil', width: 2.6, seed: 9 });
    const drip = 1.98 - ((k * 30) % 1) * (1.9 - level);
    if (k < 1) p.dot([(a + b) / 2, Math.max(drip, level)], { r: 2 + 2.4 * flow(t) });
  },
};

/** 一張一張往上貼，樹懶的手越抱越遠 */
const taylor: Figure = {
  view: { x: [-6.3, 6.3], y: [-3.1, 2.5] },
  seconds: 9,
  draw(p, k) {
    const { wave } = BRANCHES;
    const n = 1 + 10 * k;
    // 還沒貼滿的那一張，手就只彎過去一部分
    const c = wave.series(0, 11).map((v, i) => v * Math.min(Math.max(n - i + 1, 0), 1));
    p.line([-9, 0], [9, 0], { pen: 'pencil', width: 1.2, alpha: 0.6 });
    drawSloth(p, { branch: wave, a: 0, c, tilt: 0, sway: 0.05 * Math.sin(k * 14), wake: 0, fruits: [], size: p.ux / 62 });
  },
};

let hatches: Hatch[] | undefined;
const downhill = walk(START, 0.12, 40);
/** 霧裡一路往下走。霧一散，是一張睡著的臉 */
const gradient: Figure = {
  view: { x: [-5.2, 5.2], y: [-5.4, 5.4] },
  seconds: 9,
  loop: 'again',
  draw(p, k) {
    hatches ??= hatchAll(0.2);
    const go = Math.min(k / 0.5, 1) * (downhill.length - 1);
    const i = Math.min(Math.floor(go), downhill.length - 2);
    const [a, b] = [downhill[i], downhill[i + 1]];
    const at: Pt = [a[0] + (b[0] - a[0]) * (go - i), a[1] + (b[1] - a[1]) * (go - i)];
    const lift = Math.min(Math.max((k - 0.55) / 0.35, 0), 1);
    const fog = { k: 1 - lift, at, r: 2.1 + 6 * lift, seen: [], drift: k * 60 };
    drawHatch(p, hatches, (q) => clear(fog, q), Math.max(p.ux / 30, 0.45));
    drawFog(p, fog);
    drawHat(p, at, Math.max(p.ux * 0.42, 7));
  },
};

export const calculus: Record<string, Figure> = {
  'calculus-slope-tangent': slope,
  'calculus-chain-rule': chain,
  'calculus-riemann': riemann,
  'calculus-ftc': ftc,
  'calculus-taylor': taylor,
  'calculus-gradient': gradient,
};
