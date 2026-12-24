/**
 * 五台機器、掉下來的東西、簾子的畫法。只畫，不記狀態；座標一律是 px，由 Rig 換算。
 * 版面：機器在上半（top～bottom），東西掉到 p 的 y＝0 那條線上。
 */
import { PAPER, PENS, YELLOW, brush, noise, shade, write, type Pt } from '@/lib/math/paper/pen';
import type { Plot } from '@/lib/math/paper/plot';
import { num } from '@/lib/math/paper/plot';
import { EDGE, MACHINES, type Dials, type Drop, type Kind } from './distributions';

export interface Rig {
  p: Plot;
  /** 機器可以用的上下緣，px */
  top: number;
  bottom: number;
  /** 桌機是 1 */
  s: number;
}

type G = CanvasRenderingContext2D;
const INK = PENS.ink.color;
const MID = PENS.print.color;
const PALE = '#cfdcee';
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
/** 0～1 的假亂數，只看輸入 */
const spin = (n: number, k = 0) => (noise(n * 977.3 + 0.5, k * 31 + 5) + 1) / 2;

/* ------------------------------------------------ 掉下來的東西 */

export interface Bit {
  x: number;
  y: number;
  w: number;
  h: number;
  look: number;
  /** 還在空中時轉幾度 */
  turn?: number;
  red?: boolean;
  /** 等公車用：等了多久，決定臉有多臭 */
  waited?: number;
}

/** 一粒。kind 給 'blot' 就是看不出來歷的墨點（猜機器的時候用） */
export function drawBit(g: G, kind: Kind | 'blot', { x, y, w, h, look, turn = 0, red, waited = 0 }: Bit): void {
  const color = red ? PENS.red.color : INK;
  g.save();
  g.translate(x, y);
  if (kind === 'normal') {
    g.rotate((look - 0.5) * 0.5 + turn);
    const r = Math.min(w, h) * 0.52;
    const corner = (i: number, a: number): Pt => [Math.cos(a) * r * (0.95 + 0.35 * spin(look, i)), Math.sin(a) * r * (0.85 + 0.3 * spin(look, i + 9))];
    const pts = [corner(1, 0.7), corner(2, 2.3), corner(3, 3.9), corner(4, 5.5)];
    g.beginPath();
    pts.forEach((p) => g.lineTo(...p));
    g.closePath();
    const tint = Math.floor(look * 5);
    g.fillStyle = red ? (tint % 2 ? '#f6b1a9' : PENS.red.color) : [PAPER, PALE, MID, PAPER, INK][tint];
    g.fill();
    g.lineWidth = Math.max(r * 0.16, 0.8);
    g.lineJoin = 'round';
    g.strokeStyle = color;
    g.stroke();
  } else if (kind === 'binomial' || kind === 'blot') {
    const r = Math.min(w, h) * (kind === 'blot' ? 0.46 : 0.5);
    g.fillStyle = color;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
    if (kind === 'binomial' && r > 3) {
      g.strokeStyle = PAPER;
      g.lineWidth = Math.max(r * 0.2, 0.8);
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 0, r * 0.56, 3.5, 4.5);
      g.stroke();
    }
  } else if (kind === 'poisson') {
    // 一疊考卷從側面看：一張就是一條細細的邊
    const off = (look - 0.5) * w * 0.12;
    g.fillStyle = red ? '#f6b1a9' : look > 0.72 ? PALE : PAPER;
    g.strokeStyle = color;
    g.lineWidth = 0.9;
    g.beginPath();
    g.rect(off - w / 2, -h / 2, w, h);
    g.fill();
    g.stroke();
  } else if (kind === 'exponential') {
    face(g, Math.min(w, h) * 0.49, waited, color, turn);
  } else {
    g.rotate((look - 0.5) * 1.3 + turn);
    const r = Math.min(w, h) * 0.56;
    g.fillStyle = red ? PENS.red.color : [INK, MID, INK, '#46639a'][Math.floor(look * 4)];
    g.beginPath();
    g.ellipse(0, 0, r * 1.05, r * 0.72, 0, 0, 7);
    g.fill();
    g.strokeStyle = PAPER;
    g.lineWidth = Math.max(r * 0.14, 0.7);
    g.lineCap = 'round';
    g.beginPath();
    g.arc(0, -r * 1.3, r * 1.45, 1.2, 1.94);
    g.stroke();
  }
  g.restore();
}

/** 等越久臉越黑、嘴角越往下 */
export function face(g: G, r: number, waited: number, color: string, turn = 0): void {
  const mad = clamp01(waited / 14);
  g.save();
  g.rotate(turn);
  g.fillStyle = PAPER;
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
  g.fillStyle = color;
  g.globalAlpha *= mad * 0.55;
  g.fill();
  g.globalAlpha /= mad * 0.55 || 1;
  g.strokeStyle = color;
  g.lineWidth = Math.max(r * 0.17, 0.9);
  g.lineCap = 'round';
  g.stroke();
  if (r < 3.2) return g.restore();
  g.fillStyle = color;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.arc(side * r * 0.36, -r * 0.12, r * 0.13, 0, 7);
    g.fill();
    if (mad > 0.35 && r > 5) {
      g.beginPath();
      g.moveTo(side * r * 0.6, -r * (0.42 + mad * 0.2));
      g.lineTo(side * r * 0.16, -r * 0.34);
      g.stroke();
    }
  }
  const bend = 0.34 - mad * 0.8;
  g.beginPath();
  g.moveTo(-r * 0.36, r * (0.42 - bend * 0.3));
  g.quadraticCurveTo(0, r * (0.42 + bend), r * 0.36, r * (0.42 - bend * 0.3));
  g.stroke();
  g.restore();
}

/** 飛在空中的考卷，紅圈就是錯字，數得出來 */
export function drawPage(g: G, x: number, y: number, size: number, turn: number, wrong: number, look: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  const w = size * 0.78;
  g.fillStyle = PAPER;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(size * 0.03, 1);
  g.beginPath();
  g.rect(-w / 2, -size / 2, w, size);
  g.fill();
  g.stroke();
  g.strokeStyle = MID;
  g.lineWidth = Math.max(size * 0.022, 0.7);
  g.beginPath();
  for (let i = 0; i < 5; i++) {
    const ly = -size * 0.34 + i * size * 0.17;
    g.moveTo(-w * 0.38, ly);
    g.lineTo(w * (i === 4 ? 0.05 : 0.38), ly);
  }
  g.stroke();
  g.strokeStyle = PENS.red.color;
  g.lineWidth = Math.max(size * 0.04, 1.2);
  for (let i = 0; i < wrong; i++) {
    // 5 行 × 4 格，照亂數挑一格圈起來，不會疊在一起
    const slot = (i * 7 + Math.floor(look * 20)) % 20;
    g.beginPath();
    g.arc((((slot % 4) + 0.5) / 4 - 0.5) * w * 0.8, -size * 0.34 + Math.floor(slot / 4) * size * 0.17, size * 0.066, 0, 7);
    g.stroke();
  }
  g.restore();
}

/* ------------------------------------------------ 每台機器抓得到的地方 */

/** 抓點的位置（刻度、y 單位） */
export function gripsOf(kind: Kind, q: Dials, rig: Rig): Pt[] {
  const { p } = rig;
  const at = (x: number, y: number): Pt => [x, p.inv([0, y])[1]];
  if (kind === 'normal') return [at(q.mu, handY(q.sigma, rig))];
  if (kind === 'binomial') return [at(q.n * q.p, boardY(q.n, rig) + 12 * rig.s)];
  if (kind === 'poisson') return [at(eye(rig).x, lidY(q.lambda, rig))].map(([, y]) => [p.inv([eye(rig).x, 0])[0], y]);
  if (kind === 'exponential') return [at(q.gap, roadY(rig) - 30 * rig.s)];
  return [at(q.a, sieveY(rig)), at(q.b, sieveY(rig))];
}

/** 抓點被拉到 at 時，參數變成多少。from 是抓起來那一刻的參數 */
export function dialsAt(kind: Kind, q: Dials, i: number, [x, y]: Pt, rig: Rig, from = q): Dials {
  const { p, s } = rig;
  const py = p.px([0, y])[1];
  const m = MACHINES[kind];
  if (kind === 'normal') return m.keep({ mu: x, sigma: 1.2 + 2.4 * ((rig.bottom - py) / (rig.bottom - handTop(rig))) });
  if (kind === 'binomial') {
    const n = m.keep({ n: (py - 12 * s - boardTop(rig)) / rowGap(rig), p: 0.5 }).n;
    // 出口的左右位置是 n × p。直接拿 x 除以 n，只往下拉也會把釘子拉歪；所以只看左右移了多少，手抖的那一點不算
    const moved = x - from.n * from.p;
    const lean = from.p + (Math.sign(moved) * Math.max(Math.abs(moved) - 0.5, 0)) / n;
    return m.keep({ n, p: Math.abs(lean - 0.5) < 0.025 ? 0.5 : lean });
  }
  if (kind === 'poisson') {
    const e = eye(rig);
    return m.keep({ lambda: 1 + 10 * ((py - (e.y - e.r * 0.78)) / (e.r * 1.5)) });
  }
  if (kind === 'exponential') return m.keep({ gap: x });
  return m.keep(i ? { a: q.a, b: Math.max(x, q.a + 4) } : { a: Math.min(x, q.b - 4), b: q.b });
}

const handTop = (r: Rig) => r.top + 134 * r.s;
const handY = (sigma: number, r: Rig) => lerp(r.bottom, handTop(r), (sigma - 1.2) / 2.4);
const boardTop = (r: Rig) => r.top + 46 * r.s;
/** 排數多的時候山會矮，所以釘板可以往下伸進山的地盤 */
const rowGap = (r: Rig) => (r.bottom + 44 * r.s - boardTop(r)) / 16;
const boardY = (n: number, r: Rig) => boardTop(r) + n * rowGap(r);
const eye = (r: Rig) => {
  const [cx] = r.p.px([r.s < 0.8 ? 8 : 10, 0]);
  return { cx, cy: r.top + 118 * r.s, x: cx + 40 * r.s, y: r.top + 112 * r.s, r: 31 * r.s };
};
const lidY = (lambda: number, r: Rig) => eye(r).y - eye(r).r * 0.78 + ((lambda - 1) / 10) * eye(r).r * 1.5;
const roadY = (r: Rig) => r.bottom - 26 * r.s;
const sieveY = (r: Rig) => lerp(r.top, r.bottom, r.s < 0.8 ? 0.7 : 0.5);

/** 一粒從出來到落地要幾秒。x 是它會掉在哪 */
export function airtime(kind: Kind, q: Dials, x: number): number {
  if (kind === 'normal') return 1.25;
  if (kind === 'binomial') return q.n * PEG_BEAT + 0.36;
  if (kind === 'poisson') return 0.85;
  if (kind === 'exponential') return ride(x) + 0.42;
  return 0.55;
}
const PEG_BEAT = 0.06;
/** 在時間軸上等多久才等到車 */
const ride = (x: number) => Math.min(0.12 * x, 2.4);

/** 還在路上的一粒現在在哪（px）。每台機器出來的地方不一樣，走的路也不一樣 */
export function flight(kind: Kind, q: Dials, rig: Rig, d: Drop, x: number, end: Pt, age: number): { at: Pt; turn: number; waited: number } {
  const { p, s } = rig;
  const land = (from: Pt, t: number, pow = 2): Pt => [lerp(from[0], end[0], t), lerp(from[1], end[1], clamp01(t) ** pow)];
  const k = clamp01(age / airtime(kind, q, x));
  if (kind === 'normal') {
    const from: Pt = [p.px([q.mu, 0])[0], handY(q.sigma, rig) + 4 * s];
    // 一路被風推：先亂飄，最後才到位
    const sway = Math.sin(k * 9 + d.look * 6) * 48 * s * (1 - k) * k;
    const [ex, ey] = land(from, k, 1.25);
    return { at: [ex + sway, ey], turn: (1 - k) * (4 + d.look * 6), waited: 0 };
  }
  if (kind === 'binomial') {
    const rows = age / PEG_BEAT;
    const dy = rowGap(rig);
    if (rows < q.n) {
      const r = Math.floor(rows);
      let right = 0;
      for (let i = 0; i < r; i++) if (d.pegs[i] < q.p) right++;
      const f = rows - r;
      const x0 = q.n / 2 + right - r / 2;
      const x1 = x0 + (d.pegs[r] < q.p ? 0.5 : -0.5);
      return { at: [p.px([lerp(x0, x1, f), 0])[0], boardTop(rig) + rows * dy - Math.sin(f * Math.PI) * dy * 0.35 - dy * 0.4], turn: 0, waited: 0 };
    }
    return { at: land([p.px([x, 0])[0], boardY(q.n, rig)], (age - q.n * PEG_BEAT) / 0.36), turn: 0, waited: 0 };
  }
  if (kind === 'poisson') {
    const from: Pt = [eye(rig).cx - 62 * s, rig.top + 196 * s];
    const e = k * k * (3 - 2 * k);
    return { at: [lerp(from[0], end[0], e), lerp(from[1], end[1], k * k) - Math.sin(k * Math.PI) * 46 * s], turn: (1 - k) * (d.look - 0.5) * 2, waited: 0 };
  }
  if (kind === 'exponential') {
    // 在時間軸上往右等，車來了才下去
    const x0 = p.px([0, 0])[0];
    const y0 = roadY(rig) - 9 * s;
    const on = age / Math.max(ride(x), 0.01);
    if (on < 1) return { at: [lerp(x0, end[0], on), y0 - Math.abs(Math.sin(age * 16)) * 3 * s], turn: Math.sin(age * 16) * 0.16, waited: x * on };
    return { at: land([end[0], y0], (age - ride(x)) / 0.42), turn: 0, waited: x };
  }
  return { at: land([end[0], sieveY(rig) + 26 * s], k), turn: (1 - k) * 3, waited: 0 };
}

/* ------------------------------------------------ 機器本人 */

/** busy：0～1，正在掉東西 */
export function drawMachine(rig: Rig, kind: Kind, q: Dials, t: number, busy: number): void {
  ({ normal: hand, binomial: board, poisson: pupil, exponential: road, uniform: sieve })[kind](rig, q, t, busy);
}

const path = (g: G, pts: readonly Pt[], ox: number, oy: number, s: number, pen: 'ink' | 'pencil' | 'red' = 'ink', width = 2.8, seed = 1) =>
  brush(g, bend(pts).map(([x, y]) => [ox + x * s, oy + y * s] as Pt), pen, { width: Math.max(width * s, 1.3), seed, wobble: 0.5 });

/** 通過每一點的平滑線 */
function bend(pts: readonly Pt[], n = 8): Pt[] {
  if (pts.length < 3) return [...pts];
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [pts[Math.max(i - 1, 0)], pts[i], pts[i + 1], pts[Math.min(i + 2, pts.length - 1)]];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  return [...out, pts[pts.length - 1]];
}

const fillPath = (g: G, pts: readonly Pt[], ox: number, oy: number, s: number, color = PAPER) => {
  g.fillStyle = color;
  g.beginPath();
  bend(pts).forEach(([x, y]) => g.lineTo(ox + x * s, oy + y * s));
  g.closePath();
  g.fill();
};

/** 一根手指：沿著中線兩側描，指尖是圓的 */
function finger(g: G, x: number, y: number, s: number, line: readonly Pt[], w0: number, w1: number, seed: number): void {
  const c = bend(line);
  const side = (k: 1 | -1): Pt[] =>
    c.map(([cx, cy], i) => {
      const [ax, ay] = c[Math.max(i - 1, 0)];
      const [bx, by] = c[Math.min(i + 1, c.length - 1)];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const half = lerp(w0, w1, i / (c.length - 1)) / 2;
      return [cx - ((by - ay) / len) * half * k, cy + ((bx - ax) / len) * half * k];
    });
  const [l, r] = [side(1), side(-1)];
  const [ex, ey] = c[c.length - 1];
  const a0 = Math.atan2(r[r.length - 1][1] - ey, r[r.length - 1][0] - ex);
  const tip = Array.from({ length: 7 }, (_, i): Pt => [ex + (Math.cos(a0 + ((i + 1) * Math.PI) / 8) * w1) / 2, ey + (Math.sin(a0 + ((i + 1) * Math.PI) / 8) * w1) / 2]);
  const outline = [...r, ...tip, ...[...l].reverse()].map(([px, py]) => [x + px * s, y + py * s] as Pt);
  g.fillStyle = PAPER;
  g.beginPath();
  outline.forEach((p) => g.lineTo(...p));
  g.fill();
  brush(g, outline, 'ink', { width: Math.max(2.7 * s, 1.2), seed, wobble: 0.5, taper: 0 });
}

/** 捏著東西往下撒的手，指尖在 (x, y)，手臂一路伸到 up */
export function handAt(g: G, x: number, y: number, s: number, up: number): void {
  const at = ([px, py]: Pt): Pt => [x + px * s, y + py * s];
  const width = Math.max(2.8 * s, 1.3);
  finger(g, x, y, s, [[33, -62], [35, -40], [20, -16]], 15, 11, 5);
  finger(g, x, y, s, [[21, -64], [23, -36], [11, -9]], 16, 11, 6);
  finger(g, x, y, s, [[7, -64], [9, -36], [4, -5]], 16, 11, 7);
  // 手背蓋住指根
  const palm: Pt[] = [[-23, -104], [-27, -84], [-24, -62], [0, -57], [14, -60], [27, -57], [41, -64], [38, -84], [27, -104]];
  fillPath(g, palm, x, y, s);
  path(g, palm.slice(0, 3), x, y, s, 'ink', 2.8, 3);
  path(g, palm.slice(6), x, y, s, 'ink', 2.8, 4);
  path(g, [[-1, -58], [7, -62], [15, -59]], x, y, s, 'ink', 2, 14);
  path(g, [[14, -60], [21, -64], [28, -59]], x, y, s, 'ink', 2, 15);
  path(g, [[27, -58], [35, -64], [41, -62]], x, y, s, 'ink', 2, 16);
  finger(g, x, y, s, [[-14, -70], [-20, -40], [-5, -6]], 17, 12, 8);
  g.fillStyle = PAPER;
  g.beginPath();
  for (const p of [[-21, -86], [-6, -86], [-7, -66], [-22, -66]] as Pt[]) g.lineTo(...at(p));
  g.fill();
  // 袖子伸到紙外，袖口是黃的：抓這裡
  const top = Math.min(up, y - 124 * s);
  const arm: Pt[] = [at([-21, -122]), at([25, -122]), [x + 27 * s, top], [x - 24 * s, top]];
  g.fillStyle = PAPER;
  g.beginPath();
  arm.forEach((p) => g.lineTo(...p));
  g.fill();
  shade(g, arm, INK, { gap: 4 * s + 2.5, width: 3.4 * s + 1.4, alpha: 0.75 });
  brush(g, [arm[0], arm[3]], 'ink', { width, seed: 8 });
  brush(g, [arm[1], arm[2]], 'ink', { width, seed: 9 });
  const cuff: Pt[] = ([[-28, -101], [31, -101], [32, -123], [-29, -123]] as Pt[]).map(at);
  g.fillStyle = YELLOW;
  g.beginPath();
  cuff.forEach((p) => g.lineTo(...p));
  g.fill();
  cuff.forEach((p, i) => brush(g, [p, cuff[(i + 1) % 4]], 'ink', { width, seed: 10 + i, taper: 0 }));
}

function hand(rig: Rig, q: Dials, t: number, busy: number): void {
  const { p, s } = rig;
  const [x] = p.px([q.mu, 0]);
  const y = handY(q.sigma, rig) + Math.sin(t * 22) * 1.6 * s * busy;
  handAt(p.g, x + Math.sin(t * 17) * 1.2 * busy, y, s * 1.02, -20);
  const size = 15 + 7 * s;
  // 手移到最右邊的時候，字換到左邊寫
  const flip = x + 54 * s + size * 4 > p.px([EDGE + 0.9, 0])[0];
  p.text(`σ = ${num(q.sigma, 1)}`, p.inv([x, y]), { part: 'sigma', size, dx: (flip ? -44 : 54) * s, dy: -66 * s, align: flip ? 'right' : 'left' });
}

function board(rig: Rig, q: Dials, t: number): void {
  const { p, s } = rig;
  const { g } = p;
  const top = boardTop(rig);
  const gap = rowGap(rig);
  const [cx] = p.px([q.n / 2, 0]);
  const end = boardY(q.n, rig);
  const half = (q.n / 2) * p.ux;
  // 漏斗
  const mouth = 34 * s;
  g.fillStyle = PAPER;
  g.fillRect(cx - mouth, top - 44 * s, mouth * 2, 40 * s);
  for (let i = 0; i < 9; i++) drawBit(g, 'binomial', { x: cx + ((i % 5) - 2 + (i > 4 ? 0.5 : 0)) * 10 * s, y: top - (22 + Math.floor(i / 5) * 9) * s + Math.sin(t * 9 + i) * 0.7, w: 11 * s, h: 11 * s, look: 0.5 });
  brush(g, [[cx - mouth, top - 40 * s], [cx - 7 * s, top - 6 * s]], 'ink', { width: 3 * s, seed: 2 });
  brush(g, [[cx + mouth, top - 40 * s], [cx + 7 * s, top - 6 * s]], 'ink', { width: 3 * s, seed: 3 });
  // 板子的兩邊
  brush(g, [[cx - 12 * s, top - 2], [cx - half - 6 * s, end]], 'pencil', { width: 1.8, seed: 5 });
  brush(g, [[cx + 12 * s, top - 2], [cx + half + 6 * s, end]], 'pencil', { width: 1.8, seed: 6 });
  // 釘子往哪邊歪，珠子就往哪邊多
  const lean = (q.p - 0.5) * 2.1;
  const len = Math.max(3.6 * s, 1.8);
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = Math.max(3 * s, 1.8);
  g.beginPath();
  for (let r = 0; r < q.n; r++)
    for (let i = 0; i <= r; i++) {
      const [x] = p.px([q.n / 2 + i - r / 2, 0]);
      const y = top + r * gap + gap * 0.5;
      g.moveTo(x - Math.sin(lean) * len, y - Math.cos(lean) * len * 0.5);
      g.lineTo(x + Math.sin(lean) * len, y + Math.cos(lean) * len * 0.5);
    }
  g.stroke();
  g.restore();
  const exit = p.px([q.n * q.p, 0])[0];
  // 出口：珠子平均從這裡掉下去
  g.fillStyle = YELLOW;
  g.beginPath();
  for (const [x, y] of [[-15, 2], [15, 2], [8, 22], [-8, 22]]) g.lineTo(exit + x * s, end + y * s);
  g.fill();
  brush(g, [[exit - 15 * s, end + 2 * s], [exit - 8 * s, end + 22 * s]], 'ink', { width: 2.8 * s, seed: 4, taper: 0 });
  brush(g, [[exit + 15 * s, end + 2 * s], [exit + 8 * s, end + 22 * s]], 'ink', { width: 2.8 * s, seed: 5, taper: 0 });
  // 三角形上窄下寬：手機沒地方寫在旁邊，就全部寫在右上角，小一號才不會碰到斜邊
  const small = s < 0.8;
  const size = (small ? 12.5 : 15) + 6 * s;
  const side = small ? p.px([EDGE + 0.4, 0])[0] : cx + half + 26 * s;
  const y = small ? top + 58 * s - 12 : end - size * 2.9;
  const align = small ? 'right' : 'left';
  [['c', `n = ${q.n} 排`], ['p', `往右 p = ${num(q.p)}`], ['q', `往左 ${num(1 - q.p)}`]].forEach(([part, words], i) => p.text(words, p.inv([side, y + size * 1.4 * i]), { part, size, align }));
}

function pupil(rig: Rig, q: Dials, t: number, busy: number): void {
  const { p, s } = rig;
  const { g } = p;
  const e = eye(rig);
  const { cx, cy } = e;
  const desk = rig.top + 214 * s;
  const sleepy = (q.lambda - 1) / 10;
  const nod = Math.sin(t * 1.7) * 2.4 * s * sleepy;
  const o = cy + nod;
  // 身體
  path(g, [[-58, 100], [-52, 76], [-30, 66]], cx, cy, s, 'ink', 3, 20);
  path(g, [[30, 66], [52, 76], [58, 100]], cx, cy, s, 'ink', 3, 21);
  // 頭
  const head: Pt[] = [[0, -76], [48, -68], [76, -34], [80, 8], [64, 46], [30, 68], [0, 72], [-30, 68], [-64, 46], [-80, 8], [-76, -34], [-48, -68], [0, -76]];
  fillPath(g, head, cx, o, s);
  path(g, head, cx, o, s, 'ink', 3.2, 22);
  path(g, [[81, -8], [94, -14], [96, 6], [80, 18]], cx, o, s, 'ink', 2.8, 23);
  path(g, [[-81, -8], [-94, -14], [-96, 6], [-80, 18]], cx, o, s, 'ink', 2.8, 24);
  // 瀏海
  const hair: Pt[] = [[-80, -14], [-82, -52], [-50, -86], [0, -94], [50, -86], [82, -52], [80, -14], [66, -44], [46, -32], [28, -48], [6, -34], [-16, -50], [-36, -34], [-60, -46]];
  g.fillStyle = INK;
  g.beginPath();
  bend(hair.slice(0, 7)).forEach(([x, y]) => g.lineTo(cx + x * s, o + y * s));
  hair.slice(7).forEach(([x, y]) => g.lineTo(cx + x * s, o + y * s));
  g.fill();
  // 眼睛：眼皮蓋到哪，就錯多少
  for (const side of [-1, 1]) {
    const ex = cx + side * 40 * s;
    const ey = e.y + nod;
    const lid = lidY(q.lambda, rig) + nod;
    g.save();
    g.beginPath();
    g.arc(ex, ey, e.r, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
    g.clip();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(ex - 7 * s, ey + 11 * s, 10.5 * s, 0, 7);
    g.fill();
    g.fillStyle = YELLOW;
    g.fillRect(ex - e.r, ey - e.r - 2, e.r * 2, lid - ey + e.r + 2);
    g.restore();
    brush(g, bend([[ex - e.r, ey], [ex - e.r * 0.7, ey - e.r * 0.7], [ex, ey - e.r], [ex + e.r * 0.7, ey - e.r * 0.7], [ex + e.r, ey], [ex + e.r * 0.7, ey + e.r * 0.7], [ex, ey + e.r], [ex - e.r * 0.7, ey + e.r * 0.7], [ex - e.r, ey]]), 'ink', { width: 2.6 * s, seed: 30 + side });
    const k = (lid - ey) / e.r;
    const across = Math.sqrt(Math.max(1 - k * k, 0.05)) * e.r;
    brush(g, [[ex - across, lid], [ex + across, lid]], 'ink', { width: 4 * s, seed: 33 + side, taper: 0 });
  }
  // 嘴
  if (sleepy > 0.55) {
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(cx, o + 53 * s, 10 * s, (6 + 6 * sleepy) * s, 0, 0, 7);
    g.fill();
  } else path(g, [[-13, 50], [0, 54 - sleepy * 8], [13, 50]], cx, o, s, 'ink', 2.6, 26);
  // 桌子、考卷、手
  g.fillStyle = PAPER;
  g.fillRect(cx - 190 * s, desk - 1, 380 * s, 9 * s);
  brush(g, [[cx - 190 * s, desk], [cx + 190 * s, desk]], 'ink', { width: 3 * s, seed: 27 });
  brush(g, [[cx - 186 * s, desk + 9 * s], [cx + 186 * s, desk + 9 * s]], 'ink', { width: 2.2 * s, seed: 28 });
  const wag = Math.sin(t * 26) * 5 * s * busy;
  const nib: Pt = [cx - 44 * s + wag, desk - 5 * s];
  brush(g, [nib, [nib[0] + 26 * s, nib[1] - 50 * s]], 'red', { width: 6 * s, seed: 40, taper: 0, color: YELLOW });
  brush(g, [nib, [nib[0] + 26 * s, nib[1] - 50 * s]], 'ink', { width: 1.6 * s, seed: 41, taper: 0 });
  g.fillStyle = PAPER;
  g.beginPath();
  g.arc(nib[0] + 12 * s, nib[1] - 15 * s, 11 * s, 0, 7);
  g.fill();
  path(g, [[12, -26], [24, -16], [14, -4], [2, -10], [4, -22], [12, -26]], nib[0], nib[1], s, 'ink', 2.6, 42);
  path(g, [[22, -10], [58, -2], [88, -28]], nib[0], nib[1], s, 'ink', 2.8, 43);
  const size = 15 + 6 * s;
  p.text('一頁平均錯', p.inv([cx + 122 * s, cy - 14 * s]), { part: 'lambda', size });
  p.text(`λ = ${num(q.lambda, 1)} 個`, p.inv([cx + 122 * s, cy - 14 * s]), { part: 'lambda', size, dy: size * 1.4 });
}

export function busAt(g: G, x: number, y: number, s: number, t = 0, color = YELLOW): void {
  // 圓頭公車，車頭朝左：它正開往 0 那邊的站牌
  const body: Pt[] = [[-46, 0], [-47, -22], [-42, -40], [-34, -46], [36, -46], [44, -42], [46, -20], [46, 0]];
  const hop = Math.abs(Math.sin(t * 7)) * 1.4 * s;
  const o = y - 9 * s - hop;
  g.fillStyle = color;
  g.beginPath();
  body.forEach(([bx, by]) => g.lineTo(x + bx * s, o + by * s));
  g.fill();
  brush(g, [[x - 45 * s, o - 16 * s], [x + 45 * s, o - 16 * s]], 'ink', { width: Math.max(2 * s, 1), seed: 12, taper: 0, wobble: 0.4 });
  body.forEach((p, i) => i && brush(g, [body[i - 1], p].map(([bx, by]) => [x + bx * s, o + by * s] as Pt), 'ink', { width: Math.max(2.8 * s, 1.3), seed: i, taper: 0, wobble: 0.4 }));
  brush(g, [[x - 46 * s, o], [x + 46 * s, o]], 'ink', { width: Math.max(2.8 * s, 1.3), seed: 9, taper: 0 });
  g.fillStyle = PAPER;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.8 * s, 1);
  for (const [wx, w] of [[-41, 13], [-22, 15], [-3, 15], [16, 15]] as const) {
    g.beginPath();
    g.rect(x + wx * s, o - 38 * s, w * s, 13 * s);
    g.fill();
    g.stroke();
  }
  for (const wx of [-26, 27]) {
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x + wx * s, y - 7 * s, 8.5 * s, 0, 7);
    g.fill();
    g.fillStyle = PAPER;
    g.beginPath();
    g.arc(x + wx * s, y - 7 * s, 3.2 * s, 0, 7);
    g.fill();
  }
}

/** 站牌 */
export function signAt(g: G, x: number, y: number, scale: number): void {
  // 手機上字也要看得到
  const s = Math.max(scale, 0.84);
  brush(g, [[x, y], [x, y - 66 * s]], 'ink', { width: 3.4 * s, seed: 3, taper: 0 });
  g.fillStyle = PAPER;
  g.beginPath();
  g.arc(x, y - 82 * s, 17 * s, 0, 7);
  g.fill();
  brush(g, Array.from({ length: 25 }, (_, i) => [x + Math.cos(i / 3.9) * 17 * s, y - 82 * s + Math.sin(i / 3.9) * 17 * s] as Pt), 'red', { width: 3.6 * s, seed: 4, taper: 0 });
  write(g, '站', x, y - 81 * s, { size: 18 * s, align: 'center', halo: false });
}

function road(rig: Rig, q: Dials, t: number): void {
  const { p, s } = rig;
  const { g } = p;
  const y = roadY(rig);
  const [x0] = p.px([0, 0]);
  const [x1] = p.px([EDGE, 0]);
  brush(g, [[x0 - 16 * s, y], [x1 + 14 * s, y]], 'ink', { width: 3 * s, seed: 60 });
  g.strokeStyle = MID;
  g.lineWidth = 1.4;
  g.beginPath();
  for (let k = 0; k <= EDGE; k++) {
    const x = p.px([k, 0])[0];
    g.moveTo(x, y + 4 * s);
    g.lineTo(x, y + (k % 5 ? 8 : 13) * s);
  }
  g.stroke();
  signAt(g, x0 - 4 * s, y, s);
  const [bx] = p.px([q.gap, 0]);
  busAt(g, bx, y, s * 1.06, t);
  const size = 15 + 7 * s;
  p.text(`平均 ${num(q.gap, 1)} 分鐘一班`, p.inv([Math.max(bx - 46 * s, x0 + 24 * s), y - 72 * s - size * 0.65]), { part: 'lambda', size });
}

function sieve(rig: Rig, q: Dials, t: number, busy: number): void {
  const { p, s } = rig;
  const { g } = p;
  const shake = Math.sin(t * 24) * 4 * s * busy;
  const y = sieveY(rig);
  const a = p.px([q.a, 0])[0] + shake;
  const b = p.px([q.b, 0])[0] + shake;
  const up = y - 24 * s;
  const down = y + 22 * s;
  // 兩條繩子吊著
  brush(g, [[a + 18 * s, up], [p.px([q.a, 0])[0] + 30 * s, -20]], 'pencil', { width: 1.8, seed: 70 });
  brush(g, [[b - 18 * s, up], [p.px([q.b, 0])[0] - 30 * s, -20]], 'pencil', { width: 1.8, seed: 71 });
  g.fillStyle = PAPER;
  g.fillRect(a, up, b - a, down - up);
  // 裡面的豆子，永遠鋪得一樣平
  const step = 11 * s;
  const n = Math.max(Math.floor((b - a - 8 * s) / step), 1);
  for (let i = 0; i < n * 2; i++) {
    const look = spin(i, 3);
    drawBit(g, 'uniform', { x: a + 9 * s + (i % n) * step + (i >= n ? step * 0.5 : 0) * 0.8, y: down - (7 + (i >= n ? 9 : 0) + busy * 3 * Math.abs(Math.sin(t * 24 + i * 1.7))) * s, w: 12 * s, h: 12 * s, look });
  }
  for (const [x, side] of [[a, -1], [b, 1]] as const) {
    const grip: Pt[] = [[x, up + 4 * s], [x + side * 24 * s, up + 8 * s], [x + side * 24 * s, down - 10 * s], [x, down - 4 * s]];
    g.fillStyle = YELLOW;
    g.beginPath();
    grip.forEach((v) => g.lineTo(...v));
    g.fill();
    grip.forEach((v, i) => i && brush(g, [grip[i - 1], v], 'ink', { width: Math.max(2.8 * s, 1.3), seed: 75 + i, taper: 0 }));
    brush(g, [[x, up - 4 * s], [x, down]], 'ink', { width: 4 * s, seed: 72 + side, taper: 0 });
  }
  brush(g, [[a, down], [b, down]], 'ink', { width: 3.4 * s, seed: 74, taper: 0, dash: [7, 5] });
  const size = 15 + 7 * s;
  // 拉到最邊邊的時候，字往裡面讓，不要跑出紙外；篩子很窄的時候，沒貼邊的那個讓開
  const wide = size * 4.1;
  const [least, most] = [p.px([-0.9, 0])[0] - 8, Math.min(p.px([EDGE + 0.9, 0])[0] + 4, p.w - 5)];
  let endA = Math.max(a + 4, least + wide);
  let startB = Math.min(b - 4, most - wide);
  const crowded = endA + size * 0.7 - startB;
  if (crowded > 0) {
    if (startB - size * 0.7 - wide >= least) endA -= crowded;
    else startB += crowded;
  }
  p.text(`a = ${num(q.a, 1)}`, p.inv([endA, up]), { part: 'a', size, dy: -16 * s - 4, align: 'right' });
  p.text(`b = ${num(q.b, 1)}`, p.inv([startB, up]), { part: 'b', size, dy: -16 * s - 4 });
}

/* ------------------------------------------------ 架上的小圖 */

export function drawIcon(g: G, kind: Kind, w: number, h: number): void {
  const k = h / 56;
  if (kind === 'normal') {
    handAt(g, w / 2, h * 0.74, 0.42 * k, -4);
    [[-13, 0.86], [2, 0.93], [14, 0.84]].forEach(([dx, y], i) => drawBit(g, 'normal', { x: w / 2 + dx * k, y: h * y, w: 9 * k, h: 9 * k, look: [0.3, 0.9, 0.5][i] }));
  } else if (kind === 'binomial') {
    g.fillStyle = INK;
    for (let r = 0; r < 5; r++) for (let i = 0; i <= r; i++) {
      g.beginPath();
      g.arc(w / 2 + (i - r / 2) * 11 * k, h * 0.2 + r * 8.5 * k, 1.9 * k, 0, 7);
      g.fill();
    }
    g.fillStyle = PENS.red.color;
    g.beginPath();
    g.arc(w / 2 + 5.5 * k, h * 0.17, 4.2 * k, 0, 7);
    g.fill();
  } else if (kind === 'poisson') drawPage(g, w / 2, h / 2, 44 * k, 0.1, 3, 0.2);
  else if (kind === 'exponential') busAt(g, w / 2, h * 0.86, 0.72 * k);
  else {
    const [a, b, y] = [w / 2 - 28 * k, w / 2 + 28 * k, h * 0.2];
    for (let i = 0; i < 5; i++) drawBit(g, 'uniform', { x: a + (7 + i * 10.5) * k, y: y + 12 * k, w: 10 * k, h: 10 * k, look: spin(i, 3) });
    for (let i = 0; i < 4; i++) drawBit(g, 'uniform', { x: a + [8, 25, 37, 49][i] * k, y: y + [31, 38, 29, 36][i] * k, w: 9 * k, h: 9 * k, look: spin(i, 9) });
    brush(g, [[a, y], [a, y + 20 * k]], 'ink', { width: 2.6 * k, taper: 0 });
    brush(g, [[b, y], [b, y + 20 * k]], 'ink', { width: 2.6 * k, taper: 0 });
    brush(g, [[a, y + 20 * k], [b, y + 20 * k]], 'ink', { width: 2.4 * k, taper: 0, dash: [5, 4] });
  }
}

/* ------------------------------------------------ 簾子 */

/** open：0 關著、1 全開。left、right 是簾子要遮住的範圍 */
export function drawCurtain(rig: Rig, open: number, left: number, right: number, t: number, busy: number): void {
  if (open >= 1) return;
  const { g } = rig.p;
  const { s } = rig;
  const mid = (left + right) / 2;
  const hem = rig.bottom - 6 * s;
  const rod = rig.top + 16 * s;
  for (const side of [-1, 1]) {
    const edge = side < 0 ? left : right;
    const wide = Math.abs(mid - edge) * (1 - open);
    if (wide < 4) continue;
    const folds = Math.round(Math.abs(mid - edge) / (52 * s));
    const at = (u: number, v: number): Pt => {
      const pull = Math.sin(u * folds * Math.PI * 2 + 0.6) * (5 + 6 * open) * s * v;
      return [edge - side * u * wide + pull * 0.35 + Math.sin(t * 19 + u * 9) * 2.4 * s * busy * v, lerp(rod, hem, v) + (v > 0.98 ? Math.cos(u * folds * Math.PI * 2) * 5 * s : 0)];
    };
    const outline: Pt[] = [];
    for (let i = 0; i <= 40; i++) outline.push(at(i / 40, 0));
    for (let i = 40; i >= 0; i--) outline.push(at(i / 40, 1));
    g.fillStyle = '#dfe8f5';
    g.beginPath();
    outline.forEach((p) => g.lineTo(...p));
    g.fill();
    // 每一褶的暗面
    for (let i = 0; i < folds; i++) {
      const u0 = (i + 0.5) / folds;
      const dark = [at(u0, 0), at(u0, 1), at(Math.min(u0 + 0.36 / folds, 1), 1), at(Math.min(u0 + 0.3 / folds, 1), 0)];
      shade(g, dark, INK, { angle: 1.45, gap: 5, width: 4, alpha: 0.42, base: 0.1 });
      brush(g, [at(u0, 0), at(u0 + 0.02 / folds, 0.5), at(u0, 1)], 'ink', { width: 2 * s, seed: 80 + i });
    }
    brush(g, outline.slice(41), 'ink', { width: 2.8 * s, seed: 79 });
    brush(g, [at(1, 0), at(1, 0.5), at(1, 1)], 'ink', { width: 2.6 * s, seed: 78 });
  }
  brush(g, [[left - 14 * s, rod], [right + 14 * s, rod]], 'ink', { width: 6 * s, seed: 77, taper: 0 });
}
