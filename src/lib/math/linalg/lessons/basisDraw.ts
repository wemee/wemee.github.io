/** 換基底的畫面：描圖紙、戳破的洞、糖果、紙條、手指。純畫圖，不碰 DOM */
import { PENS, RULE, YELLOW, noise, write, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { isSquare, NIL, toHers, toMine, type Basis } from './basis';

export interface Hole {
  at: Pt;
  /** 紙破開的程度，會彈過頭 */
  open: number;
  seed: number;
}

export interface Board {
  basis: Basis;
  /** 糖在哪裡，和它從洞裡冒出來多少；null 是還沒挖到 */
  candy: { at: Pt; rise: number } | null;
  /** 0 還沒拿來，1 蓋好了 */
  sheet: number;
  /** 兩枝箭頭的濃淡 */
  arrows: number;
  /** 你和她各自報的數字，濃淡 */
  tags: number;
  /** 她數到第幾步 */
  walk: { says: Pt; steps: number } | null;
  /** 她數到的地方，圈起來 */
  ring: { at: Pt; k: number } | null;
  holes: readonly Hole[];
  finger: { at: Pt; press: number; alpha: number } | null;
  slip: { from: string; text: string; sway: number } | null;
  /** 紅筆的字。at 是它在講哪個地方，字就寫在旁邊；沒有就寫在紙條下面 */
  say: string;
  sayBy: Pt | null;
  /** 第三題那一排糖 */
  row: readonly Pt[] | null;
  /** 現在可以抓的點：描圖紙會蓋住底下的黃，要在紙上再畫一次 */
  grabs: readonly { at: Pt; r: number }[];
  /** 第二題：她的數字先不要講 */
  hush: boolean;
  /** 老師的字離上緣多遠；不給就接在紙條下面 */
  sayAt?: number;
  /** 靜音鈕佔掉左上角多寬 */
  left: number;
  /** 手機，字小一號 */
  small: boolean;
}

const INK = PENS.ink.color;
const RED = PENS.red.color;
const HERS = '#e07a6c';

/* ------------------------------------------------ 描圖紙 */

const SHEET = { at: [0.5, 1.95] as Pt, half: [4.15, 3.05] as Pt, lean: -0.055 };
const SHEET_SMALL = { at: [0.8, 2.15] as Pt, half: [3.1, 3.0] as Pt, lean: -0.05 };

/** 描圖紙的四個角（數學座標）。slide 是還差多少才蓋好 */
function sheetCorners(d: Board): Pt[] {
  const { at, half, lean } = d.small ? SHEET_SMALL : SHEET;
  const away = 1 - d.sheet;
  const turn = lean - away * 0.22;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [ox, oy] = [at[0] + away * (d.small ? 9 : 13), at[1] + away * 2.6];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => [ox + i * half[0] * c - j * half[1] * s, oy + i * half[0] * s + j * half[1] * c]);
}

/** 她的格子。線數有上限，箭頭拉得很短的時候才不會畫成一片紅 */
function drawLattice(p: Plot, b: Basis, corners: readonly Pt[], shift: Pt): void {
  const { g } = p;
  const line = (at: Pt, dir: Pt) => {
    const r = Math.hypot(...dir) || 1;
    const far = 30 / r;
    g.moveTo(...p.px([at[0] + shift[0] - dir[0] * far, at[1] + shift[1] - dir[1] * far]));
    g.lineTo(...p.px([at[0] + shift[0] + dir[0] * far, at[1] + shift[1] + dir[1] * far]));
  };
  const ends = corners.map((c) => toHers(b, [c[0] - shift[0], c[1] - shift[1]]));
  g.strokeStyle = HERS;
  if (ends.every((e) => e !== null)) {
    for (const [i, step, dir] of [[0, b.b1, b.b2], [1, b.b2, b.b1]] as const) {
      const [lo, hi] = [Math.min(...ends.map((e) => e![i])), Math.max(...ends.map((e) => e![i]))];
      if (hi - lo > 90) continue;
      g.lineWidth = 1.3;
      g.beginPath();
      for (let k = Math.ceil(lo); k <= hi; k++) if (k) line([step[0] * k, step[1] * k], dir);
      g.stroke();
    }
  }
  // 過原點的兩條是她的軸
  g.lineWidth = 2.6;
  g.beginPath();
  line([0, 0], b.b1);
  line([0, 0], b.b2);
  g.stroke();
}

function drawSheet(p: Plot, d: Board): void {
  if (d.sheet <= 0.001) return;
  const { g } = p;
  const corners = sheetCorners(d);
  const pts = corners.map((c) => p.px(c));
  // 右下角翹起來一點：外框少一個角，再把摺過來的那片補上去
  const curl = d.small ? 26 : 44;
  const toward = (a: Pt, b: Pt, k: number): Pt => {
    const r = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [a[0] + ((b[0] - a[0]) / r) * k, a[1] + ((b[1] - a[1]) / r) * k];
  };
  const [c0, c1] = [toward(pts[1], pts[0], curl), toward(pts[1], pts[2], curl)];
  const outline = (dx = 0, dy = 0) => {
    g.beginPath();
    for (const [x, y] of [pts[0], c0, c1, pts[2], pts[3]]) g.lineTo(x + dx, y + dy);
    g.closePath();
  };
  g.save();
  g.fillStyle = 'rgba(31, 58, 110, 0.09)';
  outline(7, 10);
  g.fill();
  g.save();
  outline();
  g.clip();
  // 描圖紙霧霧的，底下的藍格子退到後面
  g.fillStyle = 'rgba(253, 251, 248, 0.56)';
  g.fillRect(0, 0, p.w, p.h);
  const [a, b] = [pts[3], pts[1]];
  const sheen = g.createLinearGradient(...a, ...b);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
  sheen.addColorStop(0.5, 'rgba(226, 232, 240, 0.22)');
  sheen.addColorStop(0.56, 'rgba(255, 255, 255, 0.42)');
  sheen.addColorStop(1, 'rgba(222, 229, 238, 0.34)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, p.w, p.h);
  const home = d.small ? SHEET_SMALL.at : SHEET.at;
  const now: Pt = [(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2];
  drawLattice(p, d.basis, corners, [now[0] - home[0], now[1] - home[1]]);
  g.restore();
  g.strokeStyle = 'rgba(92, 98, 112, 0.55)';
  g.lineWidth = 1.3;
  outline();
  g.stroke();
  const tip: Pt = [c0[0] + (c1[0] - pts[1][0]) * 0.86, c0[1] + (c1[1] - pts[1][1]) * 0.8];
  const fold = g.createLinearGradient(...tip, ...pts[1]);
  fold.addColorStop(0, '#ffffff');
  fold.addColorStop(1, '#dfe5ee');
  g.fillStyle = fold;
  g.beginPath();
  g.moveTo(...c0);
  g.quadraticCurveTo((c0[0] + tip[0]) / 2 - 2, (c0[1] + tip[1]) / 2 + 3, ...tip);
  g.quadraticCurveTo((c1[0] + tip[0]) / 2 + 3, (c1[1] + tip[1]) / 2 + 3, ...c1);
  g.closePath();
  g.fill();
  g.stroke();
  // 是誰的紙，寫在右上角。手機寫紙條的時候那裡被蓋住了，就不寫
  if (d.small && d.sayAt !== undefined) return g.restore();
  g.save();
  g.translate(...pts[2]);
  g.rotate(Math.atan2(pts[2][1] - pts[3][1], pts[2][0] - pts[3][0]));
  write(g, '隔壁的格子', d.small ? -10 : -18, d.small ? 24 : 38, { pen: 'red', size: d.small ? 16 : 21, align: 'right' });
  g.restore();
  // 上面兩段膠帶
  for (const [i, j, t] of [[3, 2, 0.13], [2, 3, 0.13]] as const) {
    const [u, v] = [pts[i], pts[j]];
    g.save();
    g.translate(u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t);
    g.rotate(Math.atan2(pts[2][1] - pts[3][1], pts[2][0] - pts[3][0]) + (i === 3 ? -0.12 : 0.1));
    g.fillStyle = 'rgba(203, 214, 230, 0.72)';
    const w = d.small ? 40 : 62;
    g.fillRect(-w / 2, -w * 0.17, w, w * 0.34);
    g.restore();
  }
  g.restore();
}

/* ------------------------------------------------ 洞和糖 */

const holeSize = (p: Plot) => Math.min(Math.max(p.ux * 0.25, 15), 24);

function drawHole(p: Plot, { at, open, seed }: Hole): void {
  if (open <= 0) return;
  const { g } = p;
  const [x, y] = p.px(at);
  const r = holeSize(p) * open;
  const n = 7;
  const rim = Array.from({ length: n }, (_, i): Pt => {
    const t = ((i + 0.3 * noise(i * 3.1, seed)) / n) * 2 * Math.PI;
    const q = r * (0.86 + 0.16 * noise(i * 1.7, seed + 5));
    return [x + Math.cos(t) * q, y + Math.sin(t) * q];
  });
  g.save();
  g.lineJoin = 'round';
  // 往外翻的紙片
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % n];
    const mid = Math.atan2((a[1] + b[1]) / 2 - y, (a[0] + b[0]) / 2 - x) + 0.18 * noise(i * 2.3, seed + 8);
    const q = r * (1.42 + 0.2 * noise(i * 1.3, seed + 3));
    const tip: Pt = [x + Math.cos(mid) * q, y + Math.sin(mid) * q];
    g.fillStyle = 'rgba(31, 58, 110, 0.14)';
    g.beginPath();
    g.moveTo(a[0] + 2, a[1] + 4);
    g.lineTo(tip[0] + 3, tip[1] + 5);
    g.lineTo(b[0] + 2, b[1] + 4);
    g.fill();
    g.fillStyle = i % 2 ? '#ffffff' : '#eef2f8';
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(...a);
    g.quadraticCurveTo(a[0] + (tip[0] - a[0]) * 0.75 + (a[0] - b[0]) * 0.12, a[1] + (tip[1] - a[1]) * 0.75 + (a[1] - b[1]) * 0.12, ...tip);
    g.quadraticCurveTo(b[0] + (tip[0] - b[0]) * 0.75 + (b[0] - a[0]) * 0.12, b[1] + (tip[1] - b[1]) * 0.75 + (b[1] - a[1]) * 0.12, ...b);
    g.fill();
    g.stroke();
  });
  const dark = g.createRadialGradient(x, y + r * 0.35, r * 0.1, x, y, r);
  dark.addColorStop(0, '#3a4a6e');
  dark.addColorStop(1, '#17233f');
  g.fillStyle = dark;
  g.beginPath();
  rim.forEach((q) => g.lineTo(...q));
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.stroke();
  g.restore();
}

/** 兩頭扭起來的糖果，中心就在座標上 */
export function drawCandy(g: CanvasRenderingContext2D, x: number, y: number, r: number, { turn = -0.42, squash = 1, alpha = 1 } = {}): void {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(turn);
  g.scale(1 / Math.sqrt(squash), squash);
  g.lineJoin = 'round';
  g.fillStyle = 'rgba(31, 58, 110, 0.18)';
  g.beginPath();
  g.ellipse(3, 6, r * 1.02, r * 0.86, 0, 0, 7);
  g.fill();
  g.strokeStyle = INK;
  const line = Math.max(r * 0.1, 1.5);
  g.lineWidth = line;
  for (const s of [-1, 1]) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(s * r * 0.86, 0);
    g.lineTo(s * r * 1.72, -r * 0.62);
    g.quadraticCurveTo(s * r * 1.5, -r * 0.26, s * r * 1.82, -r * 0.08);
    g.quadraticCurveTo(s * r * 1.52, r * 0.18, s * r * 1.66, r * 0.6);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(s * r * 1.02, -r * 0.04);
    g.lineTo(s * r * 1.44, -r * 0.24);
    g.moveTo(s * r * 1.02, r * 0.05);
    g.lineTo(s * r * 1.4, r * 0.24);
    g.lineWidth = line * 0.7;
    g.stroke();
    g.lineWidth = line;
  }
  const body = () => {
    g.beginPath();
    g.ellipse(0, 0, r, r * 0.84, 0, 0, 7);
  };
  g.fillStyle = '#ffffff';
  body();
  g.fill();
  g.save();
  body();
  g.clip();
  g.fillStyle = RED;
  for (let i = -2; i <= 2; i++) {
    const c = i * r * 0.66;
    g.beginPath();
    g.moveTo(c - r * 0.44, -r);
    g.quadraticCurveTo(c + r * 0.3, 0, c - r * 0.2, r);
    g.lineTo(c + r * 0.12, r);
    g.quadraticCurveTo(c + r * 0.62, 0, c - r * 0.12, -r);
    g.fill();
  }
  g.fillStyle = 'rgba(255, 255, 255, 0.72)';
  g.beginPath();
  g.ellipse(-r * 0.34, -r * 0.42, r * 0.3, r * 0.13, -0.35, 0, 7);
  g.fill();
  g.restore();
  body();
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 紙條、手指 */

/** 一枝手指，指尖在 (0, 0) */
function drawFinger(g: CanvasRenderingContext2D, x: number, y: number, k: number, press: number): void {
  g.save();
  g.translate(x + 9 * (1 - press), y + 13 * (1 - press));
  g.rotate(-0.5);
  g.scale(k, k);
  const path = () => {
    g.beginPath();
    g.moveTo(-7.5, 46);
    g.lineTo(-7.5, 7.5);
    g.arc(0, 7.5, 7.5, Math.PI, 0);
    g.lineTo(8, 33);
    g.bezierCurveTo(9, 27, 19, 27, 20, 35);
    g.bezierCurveTo(22, 30, 31, 31, 31, 40);
    g.bezierCurveTo(33, 36, 41, 39, 40, 48);
    g.bezierCurveTo(40, 60, 38, 66, 34, 74);
    g.lineTo(34, 92);
    g.lineTo(2, 92);
    g.lineTo(2, 80);
    g.bezierCurveTo(-8, 72, -14, 64, -20, 54);
    g.bezierCurveTo(-23, 47, -14, 42, -7.5, 50);
    g.closePath();
  };
  g.fillStyle = 'rgba(31, 58, 110, 0.13)';
  g.save();
  g.translate(8 - 5 * press, 9 - 5 * press);
  path();
  g.fill();
  g.restore();
  g.fillStyle = '#ffffff';
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.lineJoin = 'round';
  path();
  g.fill();
  g.stroke();
  g.lineWidth = 1.7;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-3.6, 9);
  g.quadraticCurveTo(0, 2.8, 3.6, 9);
  for (const [cx, cy] of [[20, 35], [31, 41]] as const) {
    g.moveTo(cx, cy);
    g.lineTo(cx + 0.6, cy + 13);
  }
  g.moveTo(8, 33);
  g.lineTo(8, 47);
  g.stroke();
  g.restore();
}

/** 紙條貼在左上角。回傳它的下緣（px），老師的字接在下面 */
function drawSlip(p: Plot, d: Board): number {
  if (!d.slip) return d.small ? 16 : 22;
  const { g } = p;
  // 紙小（平板直拿、視窗矮）的時候紙條也小一點，才不會蓋到糖
  const k = d.small ? 1 : Math.min(Math.max(p.ux / 88, 0.66), 1);
  const [w, h] = d.small ? [168, 72] : [296, 118];
  const [x, y] = d.small ? [d.left, 12] : [d.left, 26];
  g.save();
  g.translate(x + (w * k) / 2, y);
  g.scale(k, k);
  g.rotate(-0.045 + d.slip.sway * 0.05);
  g.translate(-w / 2, 0);
  const paper = (dx = 0, dy = 0) => {
    g.beginPath();
    g.moveTo(dx, dy);
    g.lineTo(w + dx, dy + 2);
    g.lineTo(w + dx - 2, h + dy);
    // 下緣是撕的
    for (let i = 0; i <= 14; i++) g.lineTo(w - 2 - ((w - 3) * i) / 14 + dx, h + dy + (i % 2 ? 2.6 : -1.4) + 1.6 * noise(i * 2.1, 5));
    g.closePath();
  };
  g.fillStyle = 'rgba(31, 58, 110, 0.14)';
  paper(4, 6);
  g.fill();
  g.fillStyle = '#ffffff';
  paper();
  g.fill();
  g.strokeStyle = 'rgba(31, 58, 110, 0.75)';
  g.lineWidth = 1.4;
  g.stroke();
  // 對折過的痕跡
  g.strokeStyle = 'rgba(31, 58, 110, 0.14)';
  g.beginPath();
  g.moveTo(w * 0.52, 2);
  g.lineTo(w * 0.51, h - 2);
  g.stroke();
  g.fillStyle = 'rgba(203, 214, 230, 0.85)';
  g.save();
  g.translate(w / 2, 1);
  g.rotate(0.05);
  g.fillRect(-w * 0.13, -8, w * 0.26, 15);
  g.restore();
  write(g, d.slip.from, d.small ? 13 : 22, d.small ? 22 : 33, { pen: 'pencil', size: d.small ? 16 : 20, halo: false });
  write(g, d.slip.text, d.small ? 13 : 22, d.small ? 49 : 79, { pen: 'red', size: d.small ? 27 : 47, halo: false });
  g.restore();
  return y + h * k + (d.small ? 6 : 10);
}

/* ------------------------------------------------ 整張 */

export const pair = ([x, y]: Pt, digits = 1) => `(${num(x, digits)}, ${num(y, digits)})`;

function drawName(p: Plot, i: 1 | 2, tip: Pt, small: boolean, alpha: number): void {
  const [x, y] = p.px(tip);
  const [ox, oy] = p.px([0, 0]);
  const r = Math.hypot(x - ox, y - oy) || 1;
  const size = small ? 20 : 26;
  const [tx, ty] = [x + ((x - ox) / r) * size, y + ((y - oy) / r) * size * 0.95];
  write(p.g, 'b', tx - 4, ty, { pen: 'red', size, align: 'center', alpha });
  write(p.g, String(i), tx + size * 0.3, ty + size * 0.3, { pen: 'red', size: size * 0.62, align: 'center', alpha });
}

/** 她怎麼走到那裡：先沿 b1，再沿 b2。steps 是走到第幾步，走不滿一步也畫 */
function drawWalk(p: Plot, b: Basis, says: Pt, steps: number, small: boolean, count: boolean): void {
  const legs = [
    { n: says[0], step: b.b1, from: [0, 0] as Pt, part: 'x' },
    { n: says[1], step: b.b2, from: toMine(b, [says[0], 0]), part: 'y' },
  ];
  let left = steps;
  legs.forEach(({ n, step, from, part }, leg) => {
    const go = Math.min(Math.abs(n), Math.max(left, 0));
    left -= Math.abs(n);
    if (go <= 0.001) return;
    const s = Math.sign(n);
    const at = (k: number): Pt => [from[0] + step[0] * s * k, from[1] + step[1] * s * k];
    p.line(from, at(go), { pen: 'red', part, width: small ? 6 : 8, alpha: 0.4, taper: 0, seed: 81 + leg });
    for (let k = 1; k <= go + 0.001; k++) {
      p.dot(at(k), { pen: 'red', r: small ? 4.5 : 6, seed: 85 + leg * 10 + k });
      if (!count) continue;
      // 數到幾，寫在前進方向的左手邊
      const r = Math.hypot(...step) || 1;
      const side = small ? 13 : 18;
      p.text(num(k * s), at(k - 0.5), { pen: 'red', size: small ? 19 : 26, align: 'center', dx: (-step[1] * s * side) / r, dy: (-step[0] * s * side) / r });
    }
  });
}

/** 格子是方的時候，各量各的影子就好 */
function drawShadows(p: Plot, b: Basis, v: Pt, hers: Pt): void {
  for (const [i, dir, seed] of [[0, b.b1, 91], [1, b.b2, 94]] as const) {
    const foot: Pt = [dir[0] * hers[i], dir[1] * hers[i]];
    p.line(v, foot, { pen: 'pencil', width: 1.5, dash: [7, 6], seed });
    if (Math.hypot(...foot) > 0.3 && Math.hypot(v[0] - foot[0], v[1] - foot[1]) > 0.3) p.angle(foot, v, [0, 0], { pen: 'red', r: 16, width: 2, tolerance: 0.05, seed: seed + 1 });
  }
}

export function drawBoard(p: Plot, d: Board): void {
  const { g } = p;
  const { small, basis } = d;
  // 一格就是 1，不要自己切成半格
  p.grid('square', RULE, p.ux * 0.9);
  // 你的軸，數字印在上面
  p.line([-40, 0], [40, 0], { pen: 'ink', width: 1.8, seed: 1 });
  p.line([0, -40], [0, 40], { pen: 'ink', width: 1.8, seed: 2 });
  const { box } = p;
  const size = small ? 15 : 18;
  for (let i = Math.ceil(box.x[0]); i <= box.x[1]; i++) if (i) p.text(num(i), [i, 0], { size, dy: small ? 13 : 16, align: 'center', color: '#46639a' });
  for (let i = Math.ceil(box.y[0]); i <= box.y[1]; i++) if (i && p.px([0, i])[1] > 14) p.text(num(i), [0, i], { size, dx: small ? -8 : -10, align: 'right', color: '#46639a' });

  drawSheet(p, d);
  const hers = d.candy ? toHers(basis, d.candy.at) : null;

  g.fillStyle = YELLOW;
  for (const { at, r } of d.grabs) {
    const [x, y] = p.px(at);
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }

  if (d.arrows > 0) {
    g.save();
    g.globalAlpha *= d.arrows;
    if (d.walk) drawWalk(p, basis, d.walk.says, d.walk.steps, small, true);
    if (d.tags > 0.02 && d.candy) {
      const v = d.candy.at;
      if (hers && !d.hush && isSquare(basis)) drawShadows(p, basis, v, hers);
      else p.curve([[v[0], 0], v], { pen: 'ink', width: 1.5, dash: [7, 6], seed: 77, alpha: 0.8 * d.tags });
      if (hers && !d.hush) drawWalk(p, basis, hers, 99, small, false);
    }
    p.arrow([0, 0], basis.b1, { pen: 'red', part: 'b1', width: small ? 4 : 5, head: small ? 15 : 19 });
    p.arrow([0, 0], basis.b2, { pen: 'red', part: 'b2', width: small ? 4 : 5, head: small ? 15 : 19 });
    g.restore();
    drawName(p, 1, basis.b1, small, d.arrows);
    drawName(p, 2, basis.b2, small, d.arrows);
  }
  p.dot([0, 0], { r: small ? 5 : 6.5, seed: 3 });

  if (d.ring && d.ring.k > 0) p.circle(d.ring.at, (holeSize(p) * 1.45) / p.ux, { pen: 'red', width: 3, to: -1.9 + 6.6 * d.ring.k, seed: 66 });
  for (const h of d.holes) drawHole(p, h);

  if (d.row) {
    for (const v of d.row) {
      const [x, y] = p.px(v);
      drawCandy(g, x, y, small ? 9 : 13);
      const c = toHers(basis, v);
      const ok = c && Math.abs(c[1]) < NIL;
      const text = c ? num(c[1], 1) : '?';
      p.text(text, v, { pen: ok ? 'ink' : 'red', size: small ? 19 : 26, align: 'center', dy: small ? -21 : -31 });
    }
  }

  if (d.candy) {
    const { at, rise } = d.candy;
    const [x, y] = p.px(at);
    const r = holeSize(p) * 1.22;
    if (p.lit === 'v') p.dot(at, { r: r * 0.8, part: 'v' });
    if (rise > 0) drawCandy(g, x, y - Math.max(rise - 1, 0) * r * 2.4, r * Math.min(rise, 1.15), { squash: 1 + (rise - 1) * 0.35 });
    if (d.tags > 0.02) drawTags(p, d, at, hers);
  }

  if (d.finger && d.finger.alpha > 0) {
    const [x, y] = p.px(d.finger.at);
    g.save();
    g.globalAlpha *= d.finger.alpha;
    drawFinger(g, x, y, small ? 0.72 : 0.95, d.finger.press);
    g.restore();
  }

  const under = drawSlip(p, d);
  if (!d.say) return;
  const type = small ? 20 : 27;
  if (!d.sayBy) return p.text(d.say, p.inv([d.left + 4, (d.sayAt ?? under) + (small ? 16 : 24)]), { pen: 'red', size: type });
  // 寫在講的那個地方旁邊：右邊放得下就右邊，再來左邊，都不行就置中寫在下面
  const [x, y] = p.px(d.sayBy);
  const long = width(d.say, type);
  const gap = holeSize(p) * 2.5;
  const right = p.w - p.covered - 10;
  // 她從右邊走過來，右邊就讓給她的腳步
  const busy = !!d.walk && basis.b2[0] * Math.sign(d.walk.says[1]) < 0 && x - gap - long > 10;
  if (!busy && x + gap + long < right) write(g, d.say, x + gap, y, { pen: 'red', size: type });
  else if (x - gap - long > 10) write(g, d.say, x - gap, y, { pen: 'red', size: type, align: 'right' });
  else write(g, d.say, Math.min(Math.max(x - long / 2, 10), right - long), y + gap, { pen: 'red', size: type });
}

/** 一行字大約多寬 */
const width = (text: string, size: number) => [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 1 : 0.54), 0) * size;

/** 糖旁邊的兩句話：你說、她說 */
function drawTags(p: Plot, d: Board, at: Pt, hers: Pt | null): void {
  const { small } = d;
  const size = small ? 21 : 30;
  const [x, y] = p.px(at);
  const [mine, theirs] = [`你說 ${pair(at)}`, hers ? `她說 ${pair(hers)}` : '她說不出來'];
  const wide = Math.max(width(mine, size), width(theirs, size));
  const room = [x - wide - 60 > 0, x + wide + 60 < p.w - p.covered];
  // 她從右邊走過來，字就寫在左邊
  const from = hers && !d.hush ? d.basis.b2[0] * Math.sign(hers[1]) : 0;
  const right = from < -0.05 && room[0] ? false : room[1];
  const [dx, align] = right ? [small ? 40 : 54, 'left' as const] : [small ? -40 : -54, 'right' as const];
  const top = Math.min(Math.max(y, size * 1.6), p.h - size * 1.6);
  const spot = p.inv([x + dx, top]);
  p.text(mine, spot, { size, align, dy: size * (d.hush ? 0.7 : -0.62), alpha: d.tags });
  if (!d.hush) p.text(theirs, spot, { pen: 'red', size, align, dy: size * 0.62, alpha: d.tags });
}
