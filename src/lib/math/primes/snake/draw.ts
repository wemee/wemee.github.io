/** 第一間的畫面：路燈上的蛇、地上長出來的果子、83 條的樹。拿到什麼畫什麼，不記狀態 */
import { clamp, ease, lerp } from '@/lib/kit/juice';
import { NIGHT, backdrop, box, dot, lamp, poly, text, type G } from '../night';
import { KINDS, LEAVES, LONGEST, ROWS, type Taste } from './species';

const TAU = Math.PI * 2;
/** 破掉的字用亮一點的紅，畫在夜色上才讀得清楚 */
export const RED = '#ff6a55';
const LIT = '#ffe9a8';
/** 蛇皮。不能和柱子同色，也不用紅的：紅色留給咬錯 */
const SKIN = '#c9c3b0';

export interface Fruit { d: number; x: number; y: number; r: number; /** 0 還沒長出來 ～ 1 */ size: number; taste: Taste; /** 0 新鮮 ～ 1 爛了 */ rot: number }
export interface Crumb { d: number; x: number; y: number; turn: number; size: number; fade: number; bad: boolean }

export interface Look {
  w: number;
  h: number;
  /** 標題下緣 */
  top: number;
  ground: number;
  now: number;
  /** 身體，頭在最前面 */
  body: number[];
  /** 最後一節的大小，和亮度：0 還不知道、1 亮著、2 剛亮起來那一下 */
  pop: number;
  lit: number;
  /** 一節佔多高。蛇越長越擠，柱子永遠還有空位，才不會以為是柱子不夠長 */
  pitch: number;
  lamp: number;
  /** 撲向哪裡、撲出去多遠 */
  lunge: { x: number; y: number; k: number } | null;
  /** 吞下去的東西走到第幾節 */
  lump: number;
  /** 聞一聞，舌頭伸多長 */
  tongue: number;
  /** 0～1，咬到自己的時候整條抖 */
  hurt: number;
  sign: string;
  signColor: string;
  note: string;
  crumbs: Crumb[];
  fruits: Fruit[];
  /** 樹：0 看蛇，1 看樹 */
  map: number;
  /** 樹長到第幾層。看過盡頭之前只畫走過的 */
  rows: number;
  all: boolean;
  seen: ReadonlySet<number>;
  here: number;
}

/** 柱子有多高，燈就多大 */
const lampSize = (v: Look) => (v.ground - v.top - 20) / 182;
export const headY = (v: Look) => v.ground - 172 * lampSize(v) + v.pitch * 0.72;
export const pitchFor = (high: number, len: number) => Math.min(62, (high * 0.9) / (Math.max(len, 3) + 1.9));
export const spot = (v: Look, i: number): [number, number] => [
  v.w / 2 + (i % 2 ? 1 : -1) * v.pitch * 0.4 + Math.sin(v.now * 1.6 + i * 0.9) * v.pitch * 0.035,
  headY(v) + i * v.pitch,
];

export function draw(g: G, v: Look): void {
  const { w, h, ground } = v;
  backdrop(g, { w, h, u: clamp(h / 800, 0.72, 1.15), ground, step: 74, px: w / 2 });
  if (v.map < 1) {
    g.save();
    g.globalAlpha = 1 - v.map;
    field(g, v);
    g.restore();
  }
  if (v.map > 0) tree(g, v);
}

function field(g: G, v: Look) {
  const { ground } = v, x = v.w / 2, s = lampSize(v), alpha = g.globalAlpha;
  lamp(g, x + 20 * s, ground, { size: s, glow: v.lamp, spread: Math.min(130, v.w * 0.3) });
  for (const f of v.fruits) stalk(g, f, ground);
  for (const f of v.fruits) if (f.size > 0.02) fruit(g, f, v.now);
  snake(g, v);
  for (const c of v.crumbs) {
    g.save();
    g.globalAlpha = alpha * c.fade;
    g.translate(c.x, c.y);
    g.rotate(c.turn);
    tile(g, 0, 0, c.size, c.d, c.bad ? NIGHT.red : NIGHT.steel, NIGHT.cream);
    g.restore();
  }
  // 路上每一盞燈下面都寫著號碼，這盞也一樣
  const size = Math.min(44, v.h * 0.056);
  if (v.sign) text(g, v.sign, x, ground + (v.note ? 24 : 33), size, v.signColor);
  if (v.note) text(g, v.note, x, ground + 53, 17, v.signColor);
}

function stalk(g: G, f: Fruit, ground: number) {
  if (f.taste === 'gone' && f.size < 0.02) return;
  const k = f.taste === 'gone' ? f.size : 1, y = lerp(ground, f.y + f.r * 0.8, k), bend = f.d % 2 ? 8 : -8;
  g.strokeStyle = NIGHT.wood;
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(f.x + bend, ground);
  g.quadraticCurveTo(f.x - bend, (ground + y) / 2, f.x, y);
  g.stroke();
}

function fruit(g: G, f: Fruit, now: number) {
  const r = f.r * f.size * lerp(1, 0.82, f.rot), x = f.x, y = f.y + Math.sin(now * 1.3 + f.d * 2) * 3 * (1 - f.rot), base = g.globalAlpha;
  poly(g, [[x + r * 0.05, y - r * 0.9], [x + r * 0.7, y - r * 1.5], [x + r * 0.62, y - r * 0.86]], f.rot > 0.5 ? NIGHT.wall2 : NIGHT.wood);
  dot(g, x, y, r, NIGHT.wall);
  g.globalAlpha = base * (1 - f.rot);
  dot(g, x, y, r, NIGHT.cream);
  if (f.taste === 'good') { g.strokeStyle = NIGHT.yellow; g.lineWidth = 5; g.beginPath(); g.arc(x, y, r - 1, 0, TAU); g.stroke(); }
  g.globalAlpha = base;
  text(g, f.d, x, y + 1, r * 1.12, f.rot > 0.5 ? NIGHT.dim : NIGHT.ink);
}

function tile(g: G, x: number, y: number, size: number, d: number | string, fill: string, ink: string, round = 0.2) {
  const a = size * 0.5;
  g.beginPath();
  g.roundRect(x - a * 1.12, y - a, a * 2.24, a * 2, size * round);
  g.fillStyle = fill;
  g.fill();
  text(g, d, x, y + size * 0.04, size * 0.86, ink);
}

function snake(g: G, v: Look) {
  const { body, pitch } = v, n = body.length, last = n - 1;
  const shake = v.hurt ? Math.sin(v.now * 70) * v.hurt * pitch * 0.12 : 0;
  const at = (i: number): [number, number] => { const [x, y] = spot(v, i); return [x + shake * (i % 2 ? 1 : -1), y]; };
  if (!n) return egg(g, ...spot(v, 0), pitch, v.now);
  const home = at(0), k = v.lunge?.k ?? 0;
  const head: [number, number] = v.lunge ? [lerp(home[0], v.lunge.x, k), lerp(home[1], v.lunge.y, k)] : home;

  // 身體：一條線繞著柱子左一下右一下，最後收成尾巴尖
  const grown = last + (n > 1 ? v.pop - 1 : 0);
  g.strokeStyle = SKIN;
  g.lineWidth = pitch * 0.42;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...home);
  for (let i = 1; i <= Math.ceil(grown); i++) bend(g, at(i - 1), i <= grown ? at(i) : mix(at(i - 1), at(i), grown - i + 1), pitch);
  g.stroke();
  const tip = grown % 1 ? mix(at(Math.floor(grown)), at(Math.ceil(grown)), grown % 1) : at(grown), side = last % 2 ? -1 : 1;
  g.lineWidth = pitch * 0.26;
  g.beginPath();
  g.moveTo(...tip);
  g.quadraticCurveTo(tip[0] + side * pitch * 0.1, tip[1] + pitch * 0.75, tip[0] + side * pitch * 0.75, tip[1] + pitch * 0.72);
  g.stroke();
  // 撲出去的脖子
  if (k > 0) {
    g.lineWidth = pitch * 0.42;
    g.beginPath();
    g.moveTo(...home);
    g.quadraticCurveTo((home[0] + head[0]) / 2, Math.min(home[1], head[1]) - pitch * 0.5 * k, ...head);
    g.stroke();
  }

  for (let i = last; i >= 1; i--) {
    const swell = 1 + 0.34 * Math.exp(-(((v.lump - i) / 0.55) ** 2)), pop = i === last ? v.pop : 1, lit = i === last ? v.lit : 1;
    const [x, y] = at(i);
    if (pop <= 0.02) continue;
    if (lit > 1) { const a = g.globalAlpha; g.globalAlpha = a * 0.4 * (lit - 1); dot(g, x, y, pitch * (1.5 - 0.6 * (lit - 1)), NIGHT.yellow); g.globalAlpha = a; }
    tile(g, x, y, pitch * 0.74 * swell * pop, body[i]!, lit > 0.5 ? (lit > 1.5 ? LIT : NIGHT.yellow) : NIGHT.cream, NIGHT.ink);
  }
  face(g, head, pitch * (1 + 0.2 * Math.exp(-((v.lump / 0.55) ** 2))) * (n === 1 ? v.pop : 1), body[0]!, v, k);
}

const mix = (a: readonly [number, number], b: readonly [number, number], k: number): [number, number] => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
function bend(g: G, a: readonly [number, number], b: readonly [number, number], pitch: number) {
  const s = Math.sign(a[0] - b[0]) || 1;
  g.bezierCurveTo(a[0] + s * pitch * 0.7, a[1] + pitch * 0.42, b[0] - s * pitch * 0.7, b[1] - pitch * 0.42, b[0], b[1]);
}

/** 頭：圓一點、大一點，兩顆眼睛凸在上面 */
function face(g: G, [x, y]: [number, number], pitch: number, d: number, v: Look, k: number) {
  const s = pitch * 0.92, left = v.lunge ? v.lunge.x < v.w / 2 : true, way = left ? -1 : 1;
  const flick = Math.max(v.tongue, v.lunge || v.hurt ? 0 : clamp(Math.sin(v.now * 2.1) * 6 - 5.2, 0, 1));
  if (flick > 0) {
    const long = s * (0.35 + 0.5 * flick), x0 = x + way * s * 0.4, y0 = y + s * 0.14;
    poly(g, [[x0, y0 - 3], [x0 + way * long, y0 - 6], [x0 + way * (long - 6), y0], [x0 + way * long, y0 + 7], [x0, y0 + 3]], NIGHT.red);
  }
  for (const side of [-1, 1]) {
    const ex = x + side * s * 0.3, ey = y - s * 0.5;
    dot(g, ex, ey, s * 0.2, NIGHT.cream);
    if (v.hurt > 0.05) { g.strokeStyle = NIGHT.ink; g.lineWidth = s * 0.06; const r = s * 0.09; g.beginPath(); g.moveTo(ex - r, ey - r); g.lineTo(ex + r, ey + r); g.moveTo(ex + r, ey - r); g.lineTo(ex - r, ey + r); g.stroke(); }
    else dot(g, ex + way * s * 0.06, ey, s * 0.09, NIGHT.ink);
  }
  const lit = v.body.length === 1 ? v.lit : 1;
  tile(g, x, y, s, d, lit > 0.5 ? NIGHT.yellow : NIGHT.cream, NIGHT.ink, 0.42);
  if (k > 0.3) { g.strokeStyle = NIGHT.ink; g.lineWidth = s * 0.07; g.beginPath(); g.moveTo(x + way * s * 0.56, y + s * 0.05); g.lineTo(x + way * s * 0.3, y + s * 0.12); g.stroke(); }
}

function egg(g: G, x: number, y: number, pitch: number, now: number) {
  g.save();
  g.translate(x, y + pitch * 0.3);
  g.rotate(Math.sin(now * 5) * 0.06);
  g.beginPath();
  g.ellipse(0, 0, pitch * 0.42, pitch * 0.54, 0, 0, TAU);
  g.fillStyle = NIGHT.cream;
  g.fill();
  text(g, '?', 0, 2, pitch * 0.6, NIGHT.ink);
  g.restore();
}

/* ------------------------------------------------ 83 條的樹 */

export function place(v: Pick<Look, 'w' | 'top' | 'ground'>, col: number, len: number): [number, number] {
  const wide = Math.min(v.w - 58, 1080), x0 = (v.w - wide) / 2 + 13;
  return [x0 + ((col + 0.5) / LEAVES) * wide, v.ground - (len / (LONGEST + 1.5)) * (v.ground - v.top)];
}

function tree(g: G, v: Look) {
  const base = v.map, size = clamp((v.w - 58) / LEAVES, 12, 25) * 1.12, row = (v.ground - v.top) / (LONGEST + 1.5);
  g.save();
  g.globalAlpha = 0.72 * base;
  box(g, 0, 0, v.w, v.ground, NIGHT.ink);
  const shown = (n: number) => v.all || v.seen.has(n);
  const born = (len: number) => ease.outCubic(clamp(v.rows - len + 1, 0, 1));
  const line = new Set<number>();
  for (let n = v.here; n; n = Math.floor(n / 10)) line.add(n);
  g.lineCap = 'round';
  for (const { n, len, col } of KINDS.values()) {
    if (!shown(n) || born(len) <= 0) continue;
    const [x, y] = place(v, col, len), parent = KINDS.get(Math.floor(n / 10)), [px, py] = parent ? place(v, parent.col, len - 1) : [x, v.ground];
    const k = born(len), on = v.seen.has(n);
    g.globalAlpha = base * (on ? 1 : 0.8);
    g.strokeStyle = line.has(n) ? NIGHT.yellow : on ? NIGHT.cream : NIGHT.steel;
    g.lineWidth = line.has(n) ? 4 : 2.5;
    g.beginPath();
    g.moveTo(px, py);
    g.bezierCurveTo(px, lerp(py, y, 0.5 * k), lerp(px, x, k), lerp(py, y, 0.5 * k), lerp(px, x, k), lerp(py, y, k));
    g.stroke();
  }
  for (const { n, len, col } of KINDS.values()) {
    if (!shown(n) || born(len) < 0.6) continue;
    const [x, y] = place(v, col, len), on = v.seen.has(n);
    g.globalAlpha = base;
    dot(g, x, y, Math.min(size * 0.62, row * 0.42), on ? NIGHT.yellow : NIGHT.wall);
    text(g, n % 10, x, y + 1, Math.min(size, row * 0.7), on ? NIGHT.ink : NIGHT.cream);
  }
  // 左邊寫每一層有幾條，第 9 層一條都沒有
  if (v.all) {
    const left = Math.max(17, place(v, 0, 1)[0] - 34);
    ROWS.forEach((count, i) => {
      g.globalAlpha = base * born(i + 1);
      text(g, count, left, place(v, 0, i + 1)[1] + 1, 17, NIGHT.cream);
    });
    const k = born(LONGEST + 1), y = place(v, 0, LONGEST + 1)[1];
    g.globalAlpha = base * k;
    text(g, 0, left, y + 1, 17, RED);
    g.strokeStyle = RED;
    g.lineWidth = 2;
    g.setLineDash([4, 8]);
    g.beginPath();
    g.moveTo(left + 16, y);
    g.lineTo(lerp(left + 16, v.w - left + 6, k), y);
    g.stroke();
    g.setLineDash([]);
    text(g, '左邊是每一層有幾條', v.w / 2, v.ground + 32, 17, NIGHT.cream);
  } else { g.globalAlpha = base; text(g, `你走過 ${v.seen.size} 條`, v.w / 2, v.ground + 32, 20, NIGHT.cream); }
  g.restore();
}
