import { PAPER, PENS, YELLOW, type Pt } from '../paper/pen';
import type { Plot } from '../paper/plot';
import { UGLY, WIDE, average, densityAt } from '../probstat/lessons/lln-clt';
import { lcg } from './maths';
import type { Figure } from './types';

const ROWS = 7;
const BALLS = 72;
const paths = (() => {
  const r = lcg(4);
  return Array.from({ length: BALLS }, () => Array.from({ length: ROWS }, () => (r() < 0.5 ? -0.5 : 0.5)));
})();
/** 釘板：每一顆都亂跳，堆起來卻有形狀 */
const distributions: Figure = {
  view: { x: [-4.6, 4.6], y: [-0.3, 5.5] },
  seconds: 9,
  loop: 'again',
  draw(p, k) {
    const top = 5;
    const pin = (row: number) => top - 0.35 - row * 0.33;
    for (let r = 0; r < ROWS; r++) for (let i = 0; i <= r; i++) p.dot([(i - r / 2) * 1, pin(r)], { pen: 'pencil', r: 2.4, seed: r * 9 + i });
    const bins = new Array<number>(ROWS + 1).fill(0);
    const now = k * 1.05 * (BALLS + 8);
    const floor = pin(ROWS - 1) - 0.3;
    for (let b = 0; b < BALLS; b++) {
      const life = (now - b) / 7;
      if (life < 0) break;
      const s = life * (ROWS + 1);
      const i = Math.floor(s);
      const end = paths[b].reduce((a, c) => a + c, 0);
      if (i >= ROWS + 1) {
        const bin = end + ROWS / 2;
        // 一層放三顆，錯開一點，像真的堆起來
        const n = bins[bin]++;
        p.dot([end + ((n % 3) - 1) * 0.27 + (n % 2) * 0.03, 0.14 + Math.floor(n / 3) * 0.24], { r: Math.max(0.12 * p.ux, 2), seed: b });
        continue;
      }
      const f = s - i;
      const x0 = paths[b].slice(0, i).reduce((a, c) => a + c, 0);
      const x1 = x0 + (paths[b][i] ?? 0);
      const y0 = i ? pin(i - 1) + 0.16 : top;
      const y1 = i < ROWS ? pin(i) + 0.16 : floor - 1.4;
      p.dot([x0 + (x1 - x0) * f, y0 + (y1 - y0) * f + (i ? 0.28 * f * (1 - f) * 2 : 0)], { pen: 'red', r: Math.max(0.13 * p.ux, 2.2), seed: b });
    }
    for (let i = 0; i <= ROWS + 1; i++) p.line([i - ROWS / 2 - 0.5, 0], [i - ROWS / 2 - 0.5, floor - 0.35], { pen: 'pencil', width: 1.3, seed: i });
    p.line([-4.1, 0], [4.1, 0], { pen: 'pencil', width: 2 });
  },
};

const DEPTHS = [1, 2, 4, 8, 24];
let rows: number[][] | undefined;
/** 一排 81 個高度，最高的地方都是 1 */
const ridges = () =>
  (rows ??= average(UGLY[0], DEPTHS).map((row) => Array.from({ length: 81 }, (_, i) => densityAt(row, (i / 80) * WIDE) / row.peak)));
/** 最上面隨便一座醜山，往下掉一排就多平均幾個，掉到底是鐘 */
const clt: Figure = {
  view: { x: [-0.3, 10.3], y: [-0.25, 6.4], free: true },
  seconds: 7,
  draw(p, k) {
    const { g } = p;
    const all = ridges();
    const down = k * 1.12 * (all.length - 1);
    const base = (i: number) => 4.1 - i;
    for (let i = 0; i < all.length && i <= down + 1; i++) {
      const f = Math.min(Math.max(down - i + 1, 0), 1);
      if (i && !f) break;
      const from = all[Math.max(i - 1, 0)];
      const y = i ? base(i - 1) + (base(i) - base(i - 1)) * f : base(0);
      const tall = i ? 1.35 : 2;
      const line = all[i].map((v, j): Pt => [(j / 80) * WIDE, y + (from[j] + (v - from[j]) * f) * tall]);
      const end = i === all.length - 1 && f === 1;
      const pts = line.map((q) => p.px(q));
      g.beginPath();
      g.moveTo(...p.px([0, y]));
      for (const q of pts) g.lineTo(...q);
      g.lineTo(...p.px([WIDE, y]));
      g.fillStyle = '#fbfcfe';
      g.fill();
      g.save();
      g.globalAlpha = end ? 0.2 : 0.22;
      g.fillStyle = end ? PENS.red.color : PENS.ink.color;
      g.fill();
      g.restore();
      p.ink(pts, { pen: end ? 'red' : 'ink', width: 2.3, wobble: 0, seed: 20 + i, taper: 0 });
    }
  },
};

const COLS = 18;
const LINES = 7;
const SICK = 5;
/** 126 人，5 人有病而且都驗得出來；沒病的 121 人裡大約一成被誤判 */
const crowd = (() => {
  const r = lcg(5);
  const all = Array.from({ length: COLS * LINES }, (_, i) => ({ i, key: r(), queue: -1, sick: false }));
  [...all].sort((a, b) => a.key - b.key).forEach((q, rank) => {
    q.sick = rank < SICK;
    if (rank < SICK + 12) q.queue = rank;
  });
  return all;
})();
/** 驗出陽性的人自己站出來排隊，大部分其實沒病 */
const bayes: Figure = {
  view: { x: [-0.8, 17.8], y: [-1.75, 7.4], free: true },
  seconds: 6,
  draw(p, k) {
    const { g } = p;
    const s = Math.min(p.ux * 0.3, p.uy * 0.23);
    for (const q of crowd) {
      const go = q.queue < 0 ? 0 : Math.min(Math.max(k * 2 - q.queue * 0.05, 0), 1);
      const ease = go * go * (3 - 2 * go);
      const home: Pt = [q.i % COLS, LINES - Math.floor(q.i / COLS)];
      const line: Pt = [q.queue + 0.5, -0.95];
      const [x, y] = p.px([home[0] + (line[0] - home[0]) * ease, home[1] + (line[1] - home[1]) * ease]);
      const pen = go > 0.05 ? (q.sick ? 'red' : 'ink') : 'pencil';
      g.save();
      g.globalAlpha = go > 0.05 ? 1 : 1 - 0.55 * Math.min(k * 2, 1);
      g.fillStyle = g.strokeStyle = PENS[pen].color;
      g.lineWidth = Math.max(s * 0.34, 1.1);
      g.lineCap = 'round';
      g.beginPath();
      g.arc(x, y - s * 0.7, s * 0.68, 0, 7);
      if (q.sick && go > 0.05) g.fill();
      else g.stroke();
      g.beginPath();
      g.moveTo(x - s * 0.95, y + s * 1.5);
      g.quadraticCurveTo(x, y - s * 0.3, x + s * 0.95, y + s * 1.5);
      g.stroke();
      g.restore();
    }
  },
};

const PRINTS = [-1.5, -0.75, -0.4, 0.1, 0.35, 1.2];
const MU = PRINTS.reduce((a, b) => a + b, 0) / PRINTS.length;
/** 搬帳篷，讓每個腳印都不意外 */
const mle: Figure = {
  view: { x: [-3.3, 3.3], y: [-0.22, 1.6], free: true },
  seconds: 7,
  rest: (k) => [-2 + 3.6 * k, 0.5],
  draw(p, _k, at) {
    const mu = Math.min(Math.max(at[0], -2.6), 2.6);
    const near = Math.abs(mu - MU) < 0.12;
    const m = near ? MU : mu;
    const tent = (x: number) => 1.35 * Math.exp(-((x - m) ** 2) / 1.5);
    for (const x of PRINTS) p.line([x, 0], [x, tent(x)], { pen: near ? 'red' : 'pencil', width: near ? 3 : 1.8, seed: 7 + x * 10 });
    p.curve(tent, { width: 3.2, pen: near ? 'red' : 'ink', seed: 2 });
    p.line([-3.5, 0], [3.5, 0], { pen: 'pencil', width: 2 });
    PRINTS.forEach((x, i) => foot(p, [x, -0.02], i));
  },
};
function foot(p: Plot, at: Pt, i: number): void {
  const [x, y] = p.px(at);
  const s = Math.min(p.ux * 0.12, 9);
  const { g } = p;
  g.save();
  g.translate(x, y + s * 0.8);
  g.rotate(i % 2 ? 0.25 : -0.2);
  g.fillStyle = PENS.ink.color;
  g.beginPath();
  g.ellipse(0, 0, s * 0.62, s, 0, 0, 7);
  g.fill();
  for (let t = -1; t <= 1; t++) {
    g.beginPath();
    g.arc(t * s * 0.55, -s * 1.25 + Math.abs(t) * s * 0.18, s * 0.24, 0, 7);
    g.fill();
  }
  g.restore();
}

const drunk = (() => {
  const r = lcg(31);
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.283185 * r());
  const land = ([x, y]: Pt) => (Math.abs(y) > 1.95 ? 0 : Math.exp(-((Math.hypot(x * 0.8, y) - 1.26) ** 2) / 0.12));
  const out: Pt[] = [[0.2, 0.1]];
  for (let i = 0; i < 2300; i++) {
    const [x, y] = out[i];
    const next: Pt = [x + gauss() * 0.85, y + gauss() * 0.85];
    out.push(r() < land(next) / land([x, y]) ? next : [x, y]);
  }
  return out;
})();
/** 醉漢的頭：領帶綁在頭上，中心在 (x, y)，r 是半徑 px */
function tipsy({ g }: Plot, [x, y]: Pt, r: number): void {
  const blob = (fill: string, path: () => void) => {
    g.beginPath();
    path();
    g.fillStyle = fill;
    g.fill();
  };
  g.save();
  g.translate(x, y);
  g.rotate(0.14);
  blob(PAPER, () => g.arc(0, 0, r * 1.22, 0, 7));
  blob(YELLOW, () => [[-0.8, -0.5], [-1.9, -0.75], [-1.75, 0.1], [-0.8, -0.1]].forEach(([a, b]) => g.lineTo(a * r, b * r)));
  blob(PENS.ink.color, () => g.arc(0, 0, r, 0, 7));
  blob(PAPER, () => g.arc(0, 0, r * 0.82, 0, Math.PI));
  blob(PAPER, () => g.rect(-r * 0.82, -r * 0.2, r * 1.64, r * 0.3));
  blob(YELLOW, () => g.rect(-r * 0.98, -r * 0.52, r * 1.96, r * 0.36));
  blob(PENS.ink.color, () => g.rect(-r * 0.45, r * 0.05, r * 0.34, r * 0.13));
  blob(PENS.ink.color, () => g.rect(r * 0.2, r * 0.05, r * 0.34, r * 0.13));
  blob(PENS.red.color, () => g.arc(r * 0.06, r * 0.36, r * 0.2, 0, 7));
  g.restore();
}
/** 醉漢亂走，腳印自己踩出一個圈 */
const markov: Figure = {
  view: { x: [-3.1, 3.1], y: [-1.95, 1.95] },
  seconds: 10,
  loop: 'again',
  draw(p, k) {
    const n = Math.max(Math.floor(k ** 1.7 * drunk.length), 2);
    const { g } = p;
    g.save();
    g.fillStyle = PENS.ink.color;
    const r = Math.max(p.ux * 0.05, 1.3);
    for (let i = 0; i < n; i++) {
      const [x, y] = p.px(drunk[i]);
      g.globalAlpha = 0.3;
      g.beginPath();
      g.ellipse(x, y, r * 0.7, r * 1.35, (i % 7) - 3, 0, 7);
      g.fill();
    }
    g.restore();
    tipsy(p, p.px(drunk[n - 1]), Math.max(p.ux * 0.3, 9));
  },
};

/** 五樣點心，愛吃的天數是 8、4、2、1、1，剛好每一題都砍一半 */
const TREATS = [8, 4, 2, 1, 1];
function treat(p: Plot, kind: number, [x, y]: Pt, s: number): void {
  const at = (list: number[][]): Pt[] => list.map(([a, b]) => [x + a * s, y + b * s]);
  const box = (list: number[][], fill: string, pen: 'ink' | 'red' = 'ink') => {
    const q = at(list);
    p.g.beginPath();
    q.forEach((c) => p.g.lineTo(...c));
    p.g.fillStyle = fill;
    p.g.fill();
    p.ink([...q, q[0]], { pen, width: Math.max(s * 0.07, 1.4), seed: kind, wobble: 0.3 });
  };
  const oval = (cx: number, cy: number, rx: number, ry: number) => Array.from({ length: 16 }, (_, i) => [cx + rx * Math.cos((i / 16) * 6.2832), cy + ry * Math.sin((i / 16) * 6.2832)]);
  if (kind === 0) {
    box(oval(0, -0.16, 0.36, 0.3), YELLOW);
    box([[-0.36, -0.02], [0.36, -0.02], [0.28, 0.46], [-0.28, 0.46]], PAPER);
    p.ink(at([[0, 0.1], [0, 0.36]]), { pen: 'red', width: Math.max(s * 0.08, 1.4), seed: 1 });
  } else if (kind === 1) {
    p.ink(at([[0.04, -0.28], [0.16, -0.56]]), { width: Math.max(s * 0.09, 1.6), seed: 2 });
    box([[-0.28, -0.28], [0.28, -0.28], [0.2, 0.46], [-0.2, 0.46]], PAPER);
    for (const [a, b] of [[-0.1, 0.34], [0.09, 0.34], [0, 0.2]]) p.dot(p.inv(at([[a, b]])[0]), { r: Math.max(s * 0.07, 1.3), seed: 3 });
  } else if (kind === 2) {
    box([[-0.38, -0.05], [0.38, -0.05], [0.36, 0.24], [0, 0.32], [-0.36, 0.24]], YELLOW);
    box(oval(0, -0.06, 0.38, 0.17), PAPER);
  } else if (kind === 3) {
    box([[-0.2, -0.26], [0.2, -0.26], [0.33, 0.34], [-0.33, 0.34]], YELLOW);
    box([[-0.2, -0.26], [0.2, -0.26], [0.24, -0.06], [-0.24, -0.06]], PENS.ink.color);
  } else {
    box(oval(0, 0.04, 0.27, 0.36), '#6d7fa3');
    p.ink(at([[-0.12, -0.12], [0.02, 0.06], [-0.05, 0.24]]), { color: PAPER, width: Math.max(s * 0.06, 1.2), seed: 5 });
  }
}
/** 問是非題，一題砍一半：線有多粗，就是還剩幾天 */
const entropy: Figure = {
  view: { x: [0, 8.4], y: [-0.2, 4.8] },
  seconds: 8,
  draw(p, k) {
    const now = k * 4.7;
    const s = p.ux * 1.12;
    const node = (i: number): Pt => [1.9 + i * 1.62, 4.35 - i * 1.02];
    const leaf = (i: number): Pt => (i < 4 ? [0.75 + i * 1.72, 2.72 - i * 0.92] : [7.75, -0.04 + 0.0]);
    const thick = (d: number) => Math.max(d * p.ux * 0.052, 1.2);
    const branch = (a: Pt, b: Pt, d: number, grow: number) => {
      if (grow <= 0) return;
      const [[ax, ay], [bx, by]] = [p.px(a), p.px(b)];
      const pts = Array.from({ length: 13 }, (_, i): Pt => {
        const t = (i / 12) * Math.min(grow, 1);
        return [ax + (bx - ax) * t * t * (3 - 2 * t), ay + (by - ay) * t];
      });
      p.ink(pts, { color: '#c3d0e6', width: thick(d), taper: 0, wobble: 0, seed: 1 });
    };
    let left = 16;
    for (let i = 0; i < 4; i++) {
      const g = now - i;
      left -= TREATS[i];
      branch(node(i), [leaf(i)[0], leaf(i)[1] + 0.4], TREATS[i], g * 1.6);
      branch(node(i), i < 3 ? node(i + 1) : [leaf(4)[0], leaf(4)[1] + 0.5], left, g * 1.6);
    }
    for (let i = 0; i < 4; i++) {
      if (now < i) break;
      const [x, y] = p.px(node(i));
      p.g.fillStyle = PAPER;
      p.g.fillRect(x - s * 0.55, y - s * 0.4, s * 1.1, s * 0.8);
      p.poly([[node(i)[0] - 0.62, node(i)[1] - 0.44], [node(i)[0] + 0.62, node(i)[1] - 0.44], [node(i)[0] + 0.62, node(i)[1] + 0.44], [node(i)[0] - 0.62, node(i)[1] + 0.44]], { width: 1.8, seed: i * 9 });
      treat(p, i, [x, y], s * 0.62);
      if (now > i + 0.6) treat(p, i, p.px([leaf(i)[0], leaf(i)[1] - 0.02]), s * 0.95);
    }
    if (now > 3.6) treat(p, 4, p.px(leaf(4)), s * 0.95);
  },
};

export const probstat: Record<string, Figure> = {
  'probstat-distributions': distributions,
  'probstat-lln-clt': clt,
  'probstat-bayes': bayes,
  'probstat-mle': mle,
  'probstat-markov': markov,
  'probstat-entropy': entropy,
};
