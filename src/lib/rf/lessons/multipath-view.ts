/**
 * 把登山地圖一路放大到兩公尺：等高線兩公分一條，最高峰是一顆石頭，人從頭頂看下去。
 * 全部是純繪圖函式；座標公尺，畫面 px。
 */
import { halo, INK, MAP_FONT } from '../map/basemap';
import type { Spot } from '../map/terrain';
import { SIGNAL } from '../map/waves';
import { HOLE, meanAmp, PAIR, REACH, sheet, tips, type Link, type Mix } from './multipath';

export interface Ground {
  width: number;
  height: number;
  /** 地的正中間在畫面上哪裡 */
  cx: number;
  cy: number;
  /** 一公尺幾 px */
  scale: number;
}
type Ctx = CanvasRenderingContext2D;
const X = (g: Ground, m: number) => g.cx + m * g.scale;
const Y = (g: Ground, m: number) => g.cy + m * g.scale;
const SKIN = '#f3cfa6';
const CREAM = '#fffaf0';

// ───────── 一格一格的東西怎麼連成線 ─────────

/** marching squares：把 field 等於 level 的地方連起來。每一小段給兩個端點和「往低處」的方向 */
function trace(field: Float32Array, nx: number, ny: number, level: number, each: (ax: number, ay: number, bx: number, by: number) => void) {
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const q = j * nx + i;
      const [a, b, c, d] = [field[q] - level, field[q + 1] - level, field[q + nx + 1] - level, field[q + nx] - level];
      const mask = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (!mask || mask === 15) continue;
      const cut: [number, number][] = [];
      if (a < 0 !== b < 0) cut.push([i + a / (a - b), j]);
      if (b < 0 !== c < 0) cut.push([i + 1, j + b / (b - c)]);
      if (c < 0 !== d < 0) cut.push([i + d / (d - c), j + 1]);
      if (d < 0 !== a < 0) cut.push([i, j + a / (a - d)]);
      for (let k = 0; k + 1 < cut.length; k += 2) each(cut[k][0], cut[k][1], cut[k + 1][0], cut[k + 1][1]);
    }
  }
}

/** field 低於 level 的地方圍成多邊形，邊緣跟 trace 的線對得起來 */
function basins(ctx: Ctx, field: Float32Array, nx: number, ny: number, level: number, cell: number) {
  ctx.beginPath();
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const q = j * nx + i;
      const v = [field[q], field[q + 1], field[q + nx + 1], field[q + nx]].map((a) => a - level);
      if (v.every((a) => a >= 0)) continue;
      const corner = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      let first = true;
      const to = (x: number, y: number) => (first ? ctx.moveTo(x * cell, y * cell) : ctx.lineTo(x * cell, y * cell), (first = false));
      for (let k = 0; k < 4; k++) {
        const m = (k + 1) % 4;
        if (v[k] < 0) to(corner[k][0], corner[k][1]);
        if (v[k] < 0 === v[m] < 0) continue;
        const t = v[k] / (v[k] - v[m]);
        to(corner[k][0] + (corner[m][0] - corner[k][0]) * t, corner[k][1] + (corner[m][1] - corner[k][1]) * t);
      }
      ctx.closePath();
    }
  }
}

// ───────── 地面 ─────────

const hash = (i: number, j: number) => {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
/** 平滑的亂數起伏，0～1 */
function bumps(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

/** 石頭：位置與半徑，公尺；高多少，公分 */
const STONES = [
  { x: 0.36, y: -0.52, r: 0.12, h: 13, name: '最高峰' },
  { x: -0.44, y: 0.46, r: 0.1, h: 10, name: '' },
  { x: 0.98, y: -0.1, r: 0.16, h: 12, name: '' },
  { x: -1.1, y: -0.3, r: 0.2, h: 11, name: '' },
  { x: 0.16, y: 0.72, r: 0.09, h: 8, name: '' },
];
/** 這塊地的高度，公分 */
function bump(x: number, y: number): number {
  let h = bumps(x * 2.1 + 7, y * 2.1 + 3) * 13 + bumps(x * 5 + 31, y * 5 + 9) * 5 + bumps(x * 13, y * 13) * 1.2 + (x - y) * 3.4;
  for (const s of STONES) {
    const d = Math.hypot((x - s.x) * 1.15, y - s.y) / s.r;
    if (d < 1) h += s.h * (1 - d ** 3);
  }
  return h;
}

export function drawGround(ctx: Ctx, g: Ground): void {
  const step = 0.02;
  const nx = Math.ceil(g.width / g.scale / step) + 2;
  const ny = Math.ceil(g.height / g.scale / step) + 2;
  const x0 = -g.cx / g.scale;
  const y0 = -g.cy / g.scale;
  const land = new Float32Array(nx * ny);
  let high = -Infinity;
  let low = Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const h = (land[j * nx + i] = bump(x0 + i * step, y0 + j * step));
    high = Math.max(high, h);
    low = Math.min(low, h);
  }
  // 暈渲：和大地圖一樣光從西北來，向陽偏暖、背光偏藍紫。先畫一格一點，再放大抹平
  const cell = step * g.scale;
  const shade = Object.assign(document.createElement('canvas'), { width: nx, height: ny });
  const small = shade.getContext('2d')!;
  const pixels = small.createImageData(nx, ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      const slope = (i ? land[q] - land[q - 1] : land[q + 1] - land[q]) + (j ? land[q] - land[q - nx] : land[q + nx] - land[q]);
      const t = (land[q] - low) / (high - low);
      const lit = Math.max(-1, Math.min(1, slope * 0.3));
      const to = lit > 0 ? [255, 250, 226] : [122, 138, 176];
      const k = Math.abs(lit) * (lit > 0 ? 0.6 : 0.55);
      [196 + 46 * t, 214 + 22 * t, 176 + 30 * t].forEach((c, n) => (pixels.data[q * 4 + n] = c + (to[n] - c) * k));
      pixels.data[q * 4 + 3] = 255;
    }
  }
  small.putImageData(pixels, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(shade, -cell / 2, -cell / 2, nx * cell, ny * cell);
  ctx.lineCap = 'round';
  for (let level = Math.ceil(low / 2) * 2; level < high; level += 2) {
    const main = level % 10 === 0;
    ctx.beginPath();
    trace(land, nx, ny, level, (ax, ay, bx, by) => {
      ctx.moveTo(ax * cell, ay * cell);
      ctx.lineTo(bx * cell, by * cell);
    });
    ctx.strokeStyle = main ? 'rgba(112, 70, 38, 0.62)' : 'rgba(126, 84, 48, 0.36)';
    ctx.lineWidth = main ? 1.5 : 0.9;
    ctx.stroke();
  }
  // 草叢
  ctx.strokeStyle = 'rgba(42, 110, 77, 0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let n = 0; n < 60; n++) {
    const [px, py] = [X(g, (hash(n, 5) - 0.5) * 3.6), Y(g, (hash(n, 9) - 0.5) * 2.4)];
    for (const lean of [-5, 0, 5]) {
      ctx.moveTo(px + lean * 0.4, py);
      ctx.quadraticCurveTo(px + lean * 0.5, py - 6, px + lean, py - 9 + Math.abs(lean) * 0.5);
    }
  }
  ctx.stroke();
  // 螞蟻走的路，照山徑的畫法
  ctx.beginPath();
  for (let t = 0; t <= 1; t += 0.02) ctx.lineTo(X(g, -1.7 + t * 3.4), Y(g, 0.42 + Math.sin(t * 9) * 0.13 - t * 0.12));
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = 'rgba(43, 47, 42, 0.62)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textBaseline = 'middle';
  const [px, py] = [X(g, STONES[0].x), Y(g, STONES[0].y)];
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(px, py - 6);
  ctx.lineTo(px + 6, py + 5);
  ctx.lineTo(px - 6, py + 5);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = `16px ${MAP_FONT}`;
  halo(ctx, '一顆石頭', px + 11, py - 5, INK);
  ctx.font = '700 11px ui-monospace, Menlo, monospace';
  halo(ctx, '13 公分', px + 11, py + 11, '#7a4a28');
  ctx.font = `14px ${MAP_FONT}`;
  halo(ctx, '螞蟻的路', X(g, 0.3), Y(g, 0.4), INK, 'rgba(250, 244, 226, 0.8)', 3.5);
}

// ───────── 看不見的那一層 ─────────

/** 橘點越大越大聲；帶短線的圈是洞，和地形圖上的窪地同一種畫法 */
export function drawSignal(ctx: Ctx, g: Ground, mhz: number, mix: Mix): void {
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, g.width, g.height);
  // 波長短，洞小，格子和網點都要細一點
  const fine = mhz > 1500 ? 0.62 : 1;
  const step = 0.0125 * fine;
  const x0 = -g.cx / g.scale;
  const y0 = -g.cy / g.scale;
  const cell = step * g.scale;
  const nx = Math.ceil(g.width / cell) + 2;
  const ny = Math.ceil(g.height / cell) + 2;
  const amp = sheet(x0, y0, step, nx, ny, mhz, mix);
  const at = (px: number, py: number) => {
    const [u, v] = [Math.max(0, px / cell), Math.max(0, py / cell)];
    const [i, j] = [Math.min(nx - 2, u | 0), Math.min(ny - 2, v | 0)];
    const [fx, fy] = [u - i, v - j];
    const q = j * nx + i;
    return (amp[q] * (1 - fx) + amp[q + 1] * fx) * (1 - fy) + (amp[q + nx] * (1 - fx) + amp[q + nx + 1] * fx) * fy;
  };

  const pitch = Math.max(7.2, g.scale * 0.0205 * (fine < 1 ? 0.8 : 1));
  const row = pitch * 0.866;
  const full = 2.05 * meanAmp();
  ctx.fillStyle = SIGNAL;
  ctx.beginPath();
  for (let j = 0; j * row < g.height + pitch; j++) {
    for (let i = 0; i * pitch < g.width + pitch; i++) {
      const [px, py] = [i * pitch + (j % 2 ? pitch / 2 : 0), j * row];
      const a = at(px, py);
      if (a < HOLE) continue;
      const r = Math.min(1, a / full) * pitch * 0.7;
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();

  // 洞底墊一點冷色，跟「還沒刮開」分得出來
  ctx.fillStyle = 'rgba(58, 74, 104, 0.2)';
  basins(ctx, amp, nx, ny, HOLE, cell);
  ctx.fill();
  ctx.beginPath();
  let n = 0;
  trace(amp, nx, ny, HOLE, (ax, ay, bx, by) => {
    ctx.moveTo(ax * cell, ay * cell);
    ctx.lineTo(bx * cell, by * cell);
    if (n++ % 2) return;
    const [mx, my] = [((ax + bx) / 2) * cell, ((ay + by) / 2) * cell];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const [ox, oy] = [(-(by - ay) / len) * cell * 0.9, ((bx - ax) / len) * cell * 0.9];
    // 短線要指向洞裡
    const inward = at(mx + ox, my + oy) < at(mx - ox, my - oy) ? 1 : -1;
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + ox * inward, my + oy * inward);
  });
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = fine < 1 ? 1.1 : 1.5;
  ctx.stroke();
}

// ───────── 人 ─────────

export interface Pose {
  /** 天線尖端：真正在聽的那一點 */
  x: number;
  y: number;
  /** 身體在尖端的哪個方向，弧度，0 是正下方（南） */
  turn: number;
  /** 走了幾公尺，決定腳在哪 */
  walked: number;
  /** 兩手各拿一支 */
  pair: boolean;
  /** 每支天線收不收得到 */
  heard: boolean[];
  /** 現在聽的是哪一支 */
  best: number;
  /** 0～1，斷線時抖一下 */
  jolt?: number;
  /** 0～1，高興得跳起來 */
  hop?: number;
}

export function drawPerson(ctx: Ctx, g: Ground, p: Pose, time: number): void {
  const cm = g.scale / 100;
  ctx.save();
  ctx.translate(X(g, p.x) + (p.jolt ? Math.sin(time * 70) * 5 * p.jolt : 0), Y(g, p.y));
  ctx.rotate(p.turn);
  const up = 1 + (p.hop ?? 0) * 0.13;
  ctx.scale(cm * up, cm * up);
  const line = 2.2 / cm;
  ctx.lineJoin = ctx.lineCap = 'round';
  const shape = (fill: string, path: () => void) => {
    ctx.beginPath();
    path();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = line;
    ctx.stroke();
  };
  const bx = p.pair ? 0 : -14;
  const by = REACH * 100;
  const hands = p.pair ? [-PAIR * 50, PAIR * 50] : [0];

  // 腳：走一步伸一隻
  const stride = Math.sin(p.walked * 9) * 13;
  for (const s of [-1, 1]) {
    shape('#5c4028', () => ctx.ellipse(bx + s * 10, by - 2 - s * stride, 5.4, 13, 0, 0, Math.PI * 2));
  }
  // 手臂
  const arm = (sx: number, sy: number, hx: number, hy: number, bend: number) => {
    for (const [w, c] of [[11, INK], [11 - line * 1.8, '#3b76a8']] as const) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + bend, (sy + hy) / 2, hx, hy);
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  };
  if (p.pair) arm(-19, by - 2, hands[0], 19, -5);
  else arm(bx - 19, by, bx - 21, by - 18 + stride * 0.3, -3);
  arm(bx + 19, by - 2, hands[hands.length - 1], 19, 5);
  if (!p.pair) shape(SKIN, () => ctx.arc(bx - 21, by - 20 + stride * 0.3, 4.6, 0, Math.PI * 2));

  // 背包、肩膀、頭
  shape('#e2b13c', () => ctx.roundRect(bx - 15.5, by + 5, 31, 22, 7));
  shape('#cf9a22', () => ctx.roundRect(bx - 10, by + 17, 20, 10, 4));
  shape('#3b76a8', () => ctx.ellipse(bx, by, 23, 10.5, 0, 0, Math.PI * 2));
  shape('#c9beb0', () => ctx.ellipse(bx, by - 9, 9, 8, 0, Math.PI, 0));
  shape('#efe6d0', () => ctx.arc(bx, by - 1.5, 10.8, 0, Math.PI * 2));
  shape('#24435e', () => ctx.arc(bx, by - 1.5, 2, 0, Math.PI * 2));

  // 手上的無線電：天線朝前，尖端就是在聽的地方。螢幕亮橘的那台就是現在聽的，和旁邊那台大的一樣
  hands.forEach((hx, i) => {
    ctx.beginPath();
    ctx.moveTo(hx, 1);
    ctx.lineTo(hx, 13);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    shape('#ffc61a', () => ctx.roundRect(hx - 4.2, 11, 8.4, 13, 2));
    shape(p.heard[i] && i === p.best ? '#ff9350' : '#aebb9d', () => ctx.roundRect(hx - 2.8, 13, 5.6, 4, 0.8));
    shape(SKIN, () => ctx.ellipse(hx + 0.6, 21, 6, 4.2, 0, 0, Math.PI * 2));
  });
  ctx.restore();

  // 天線頭：收得到是橘的，掉進洞裡是白的
  tips(p, p.turn, p.pair).forEach((t, i) => {
    const [x, y] = [X(g, t.x), Y(g, t.y)];
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 6.5;
    ctx.stroke();
    ctx.fillStyle = p.heard[i] ? SIGNAL : CREAM;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  });
}

export function drawFlag(ctx: Ctx, g: Ground, at: { x: number; y: number }, color: string, label: string, time: number): void {
  const [x, y] = [X(g, at.x), Y(g, at.y)];
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(x, y, 0.04 * g.scale, 0, Math.PI * 2);
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 48);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  const flap = Math.sin(time * 4) * 3;
  ctx.beginPath();
  ctx.moveTo(x, y - 48);
  ctx.quadraticCurveTo(x + 14, y - 50 + flap, x + 30, y - 40 + flap);
  ctx.quadraticCurveTo(x + 14, y - 36 + flap, x, y - 26);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `15px ${MAP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  halo(ctx, label, x + 14, y - 62, INK, CREAM, 5);
}

/** 斷在這裡 */
export function drawBreak(ctx: Ctx, g: Ground, at: { x: number; y: number }): void {
  const [x, y] = [X(g, at.x), Y(g, at.y)];
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(x - 7, y - 7 * s);
    ctx.lineTo(x + 7, y + 7 * s);
  }
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = '#b3261e';
  ctx.lineWidth = 3.6;
  ctx.stroke();
}

/** 一個拳頭當比例尺 */
export function drawFist(ctx: Ctx, g: Ground, x: number, y: number): void {
  const w = 0.09 * g.scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.fillStyle = SKIN;
  ctx.beginPath();
  ctx.roundRect(0, -w * 0.74, w, w * 0.62, w * 0.2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for (const t of [0.27, 0.5, 0.73]) {
    ctx.moveTo(w * t, -w * 0.72);
    ctx.lineTo(w * t, -w * 0.44);
  }
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillRect(0, 0, w, 6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0, 0, w, 6);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w / 2, 6);
  ctx.font = `14px ${MAP_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  halo(ctx, '一個拳頭，9 公分', w + 8, 3, INK, 'rgba(250, 244, 226, 0.92)', 4);
  ctx.restore();
}

// ───────── 箭頭接龍 ─────────

/** 每條路一支箭頭，頭接尾排下去。最後離起點多遠，就是有多大聲；繞回圈圈裡就是洞 */
export function drawChain(ctx: Ctx, width: number, height: number, links: Link[], end: Spot): void {
  // 圈圈和整串一起擺在正中間，能放多大就放多大
  const reach = (k: 'x' | 'y', d: 'dx' | 'dy') => {
    const all = [-HOLE, HOLE, end[k], ...links.flatMap((l) => [l[k], l[k] + l[d]])];
    const [low, high] = [Math.min(...all), Math.max(...all)];
    return { size: high - low, middle: (high + low) / 2 };
  };
  const [w, h] = [reach('x', 'dx'), reach('y', 'dy')];
  const unit = Math.min((width - 40) / w.size, (height - 34) / h.size);
  const px = (x: number, y: number): [number, number] => [width / 2 + (x - w.middle) * unit, height / 2 - (y - h.middle) * unit];
  const [ox, oy] = px(0, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(ox, oy, HOLE * unit, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(58, 74, 104, 0.16)';
  ctx.fill();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.setLineDash([]);

  type Line = [ax: number, ay: number, bx: number, by: number];
  const arrow = ([ax, ay, bx, by]: Line, thick: number, color: string) => {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 2) return;
    const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
    const head = Math.min(len, thick * 2.6);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx - ux * head, by - uy * head);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - ux * head - uy * head * 0.62, by - uy * head + ux * head * 0.62);
    ctx.lineTo(bx - ux * head + uy * head * 0.62, by - uy * head - ux * head * 0.62);
    ctx.fill();
  };
  const lines = links.map((l): Line => [...px(l.x, l.y), ...px(l.x + l.dx, l.y + l.dy)]);
  const total: Line = [ox, oy, ...px(end.x, end.y)];
  // 黑的墊在下面：它比較粗，疊在一起時兩支都看得到
  arrow(total, 6, INK);
  lines.forEach((l) => arrow(l, 3.2, SIGNAL));
  ctx.beginPath();
  ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();

  // 編號印在線旁邊，外側優先；碰到別的線或別的編號就換位置，真的沒地方就不印
  ctx.font = '700 13px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const placed: [number, number][] = [];
  lines.forEach((l, i) => {
    const [ax, ay, bx, by] = l;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 12) return;
    const clear = ([x, y]: [number, number]) =>
      x > 8 && x < width - 8 && y > 8 && y < height - 8 &&
      placed.every(([u, v]) => Math.hypot(x - u, y - v) > 15) &&
      lines.every((o) => apart(x, y, o) > 9) &&
      apart(x, y, total) > 11;
    for (const off of [12, -12, 16, -16]) {
      for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const at: [number, number] = [ax + (bx - ax) * t - ((by - ay) / len) * off, ay + (by - ay) * t + ((bx - ax) / len) * off];
        if (!clear(at)) continue;
        halo(ctx, String(i + 1), ...at, '#a63a08', CREAM, 3);
        placed.push(at);
        return;
      }
    }
  });
}

/** 點到線段多遠，px */
function apart(x: number, y: number, [ax, ay, bx, by]: [number, number, number, number]): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
