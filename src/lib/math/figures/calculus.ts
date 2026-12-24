import { PAPER, PENS, type Pt } from '../paper/pen';
import { num, type Plot } from '../paper/plot';
import { START, walk } from '../calculus/lessons/gradient';
import { clear, drawFog, drawHat, drawHatch, hatchAll, type Hatch } from '../calculus/lessons/gradient.draw';
import { BRANCHES } from '../calculus/lessons/taylor';
import { drawSloth } from '../calculus/lessons/taylor.draw';
import type { Figure } from './types';
import { drawDuck, WATER } from '../calculus/lessons/ftc.draw';
import { even, LENGTH, strips, whale } from '../calculus/lessons/riemann';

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

const TEALS = ['#4a9aab', '#5fb0b3', '#3b8299', '#79bcb8'];
/** 色紙貼鯨魚：剪得越細越合身。和第 3 課是同一隻 */
const riemann: Figure = {
  view: { x: [-0.4, 12.5], y: [-0.7, 5.4] },
  seconds: 8,
  draw(p, k) {
    const { g } = p;
    const n = 2 ** Math.min(1 + Math.floor(k * 5), 5);
    const edge = (from: number, to: number) => Array.from({ length: 25 }, (_, i) => from + ((to - from) * i) / 24).map((x): Pt => p.px([x, whale(x)]));
    for (const [i, s] of strips({ cuts: even(n), pin: 0.5 }).entries()) {
      const [x, y] = p.px([s.a, s.h]);
      const [w, h] = [(s.b - s.a) * p.ux, s.h * p.uy];
      g.fillStyle = TEALS[(i * 3 + (i >> 2)) % 4];
      g.fillRect(x, y, w, h);
      // 貼到外面的：紙和背中間的那塊塗紅
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.beginPath();
      g.moveTo(x, 0);
      edge(s.a, s.b).forEach((q) => g.lineTo(...q));
      g.lineTo(x + w, 0);
      g.fillStyle = PENS.red.color;
      g.fill();
      g.restore();
      g.strokeStyle = PAPER;
      g.lineWidth = n > 16 ? 0.8 : 1.4;
      g.strokeRect(x, y, w, h);
    }
    p.line([-0.4, 0], [12.5, 0], { pen: 'pencil' });
    p.curve(whale, { from: 0, to: LENGTH, width: 3, seed: 3 });
    p.line([LENGTH, whale(LENGTH)], [LENGTH, 0], { width: 3, seed: 4 });
    p.line([0, 0], [0, whale(0)], { width: 3, seed: 5 });
    p.curve([[12, 0.8], [11.3, 0.66], [10.5, 0.68], [9.8, 0.85], [9.3, 1.14]], { width: 2.4, seed: 6 });
    p.dot([9.6, 1.95], { r: Math.max(p.ux * 0.13, 2.4) });
  },
};

const flow = (t: number) => 0.78 + 0.55 * Math.sin(2.1 * t) - 0.1 * t;
/** 水龍頭開多大，小鴨就浮多快 */
const ftc: Figure = {
  view: { x: [-0.2, 5.6], y: [-0.35, 2.3] },
  seconds: 7,
  loop: 'again',
  draw(p, k) {
    const T = 3.4;
    const t = T * k;
    const { g } = p;
    p.line([0, 0], [T + 0.15, 0], { pen: 'pencil' });
    if (t > 0.01) {
      g.beginPath();
      g.moveTo(...p.px([0, 0]));
      for (let i = 0; i <= 40; i++) g.lineTo(...p.px([(t * i) / 40, flow((t * i) / 40)]));
      g.lineTo(...p.px([t, 0]));
      g.fillStyle = WATER;
      g.fill();
    }
    p.curve(flow, { from: 0, to: T, pen: 'pencil', width: 1.4, alpha: 0.7, seed: 4 });
    if (t > 0.03) p.curve(flow, { from: 0, to: t, width: 3, seed: 4 });
    p.line([t, 0], [t, flow(t)], { pen: 'red', width: 3.4, seed: 5 });
    // 積分用解析式算，水位才會和左邊塗的面積一模一樣
    const F = (x: number) => 0.78 * x + (0.55 / 2.1) * (1 - Math.cos(2.1 * x)) - 0.05 * x * x;
    const [a, b] = [4.05, 5.35];
    const level = 0.25 + (F(t) / F(T)) * 1.05;
    const [x0, y0] = p.px([a, level]);
    const [x1, y1] = p.px([b, 0]);
    const mid = (x0 + x1) / 2;
    if (k < 1) {
      const thick = 7 * flow(t) * (p.ux / 70);
      g.fillStyle = WATER;
      g.fillRect(mid - thick / 2, 0, thick, y0);
    }
    g.fillStyle = WATER;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    p.line([a, level], [b, level], { width: 2.4, seed: 8, color: '#2b7fa8' });
    p.curve([[a, 2.1], [a, 0], [b, 0], [b, 2.1]], { width: 2.8, seed: 9 });
    drawDuck(g, [mid + p.ux * 0.06, y0], p.ux * 0.95, 0.05 * Math.sin(k * 40));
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
