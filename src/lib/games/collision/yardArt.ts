/**
 * 工地那一幕怎麼畫。全部是純函式：給版面、給狀態，畫到 ctx 上；不碰 DOM 事件，也不知道物理。
 * 貴的東西（水泥、鋼塊的漆面）先畫在離屏畫布上，每一幀只貼圖。
 */
import { createRng, type Rng } from '../../kit/rng';
import { MAX_LEVEL, steelSide, ratioOf } from './PiCore';

export const FONT = {
  digits: '"Yard Digits", "Arial Narrow", sans-serif',
  gothic: '"Yard Gothic", "Noto Sans TC", "PingFang TC", sans-serif',
};

const INK = '#23212b';
const RED = '#e2321f';
const CHALK = '#f1ebdc';

/** 鋼塊上噴的重量：數字用噴漆字模，單位另外排小一點 */
export const WEIGHT: [string, string][] = [
  ['1', '公斤'], ['100', '公斤'], ['10', '噸'], ['1000', '噸'], ['10', '萬噸'], ['1000', '萬噸'], ['10', '億噸'],
];
/** 牆上每一排前面的小字 */
export const TIMES = ['一樣重', '100 倍', '1 萬倍', '100 萬倍', '1 億倍', '100 億倍', '1 兆倍'];

/* ---------------- 版面 ---------------- */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  w: number;
  h: number;
  tall: boolean;
  /** 牆面的 x；小鋼塊的左緣貼到這裡就是撞牆 */
  wall: number;
  rail: number;
  small: number;
  /** 各級大鋼塊的邊長 */
  big: number[];
  /** 一公尺畫幾 px（模擬裡大的一開始離牆 1 公尺） */
  meter: number;
  board: Box;
  rows: { x: number; y: number; pitch: number; size: number; label: number };
  /** 七排都滿了才蓋的章，中心點與寬 */
  seal: { x: number; y: number; w: number };
}

export function layoutYard(w: number, h: number): Layout {
  const tall = w < 860;
  // 和 collision/index.astro 的 --floor 同一組數字
  const floor = tall ? Math.max(252, Math.min(262, h * 0.34)) : Math.min(196, h * 0.27);
  const rail = Math.round(h - floor);
  const wall = tall ? Math.round(Math.max(26, w * 0.05)) : Math.round(Math.max(64, w * 0.075));
  const small = Math.round(tall ? Math.min(64, w * 0.103) : Math.min(96, rail * 0.115));
  const top = rail * 1.3;
  const big = Array.from({ length: MAX_LEVEL + 1 }, (_, i) => Math.round(small * (top / small) ** (i / MAX_LEVEL)));
  // 停車的地方只露出左邊一截：夠抓、又不擋牆上的數字
  const parked = w - (tall ? Math.max(78, w * 0.145) : Math.max(150, w * 0.145));

  const boardW = tall ? Math.min(600, w - 32) : Math.min((w - wall) * 0.47, rail * 1.12);
  const boardH = boardW * (tall ? 0.4 : 0.36);
  const board = { x: tall ? 16 : wall + (w - wall) * 0.045, y: tall ? 20 : 34, w: boardW, h: boardH };
  const rows = tall
    ? { x: wall + 22, y: board.y + boardH + 26, pitch: 0, size: 0, label: 62 }
    : { x: board.x + boardW + w * 0.032, y: 40, pitch: 0, size: 0, label: Math.max(74, w * 0.057) };
  // 直式的小鋼塊就停在最後一排前面，要讓開
  const room = rail - rows.y - (tall ? small + 12 : 24);
  rows.pitch = Math.min(room / (MAX_LEVEL + 1), tall ? 54 : 120);
  // 最長的那排有七個數字加一個小數點，右邊不能碰到停著的鋼塊
  rows.size = Math.min(rows.pitch * 0.94, (parked - rows.x - rows.label - 26) / ((MAX_LEVEL + 1) * PITCH + 0.13));
  const seal = tall
    ? { x: parked - 72, y: rows.y + rows.pitch * 1.1, w: 132 }
    : { x: board.x + boardW / 2, y: (board.y + boardH + rail - small) / 2, w: Math.min(boardW * 0.66, (rail - small - board.y - boardH) * 1.9) };
  return { w, h, tall, wall, rail, small, big, meter: parked - wall - small, board, rows, seal };
}

/* ---------------- 材質 ---------------- */

type Ctx = CanvasRenderingContext2D;

function sheet(w: number, h: number, dpr: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * dpr);
  canvas.height = Math.ceil(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  return [canvas, ctx];
}

/** 一張 256×256 的細顆粒，中間灰，疊上去不會改變平均亮度 */
function grain(rng: Rng, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const data = ctx.createImageData(256, 256);
  for (let i = 0; i < data.data.length; i += 4) {
    const dark = rng.next() < 0.5;
    data.data[i] = data.data[i + 1] = data.data[i + 2] = dark ? 0 : 255;
    data.data[i + 3] = rng.next() ** 2 * strength * 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

function speckle(ctx: Ctx, tile: HTMLCanvasElement, w: number, h: number) {
  ctx.fillStyle = ctx.createPattern(tile, 'repeat')!;
  ctx.fillRect(0, 0, w, h);
}

function blotches(ctx: Ctx, rng: Rng, w: number, h: number, count: number, size: number, colors: string[]) {
  for (let i = 0; i < count; i++) {
    const x = rng.next() * w;
    const y = rng.next() * h;
    const r = size * (0.4 + rng.next());
    const color = rng.pick(colors);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, color);
    glow.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

/** 清水模牆：模板接縫、螺栓孔、流下來的水漬，和鷹架的影子 */
function paintBack(l: Layout, dpr: number): HTMLCanvasElement {
  const { w, h, rail, wall, tall } = l;
  const rng = createRng(77);
  const [canvas, ctx] = sheet(w, h, dpr);

  const base = ctx.createLinearGradient(w, 0, 0, rail);
  base.addColorStop(0, '#ded7c6');
  base.addColorStop(0.55, '#c8c1b2');
  base.addColorStop(1, '#a9a49a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, rail);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, rail);
  ctx.clip();

  const panelW = tall ? 178 : 300;
  const panelH = tall ? 168 : 190;
  for (let y = rail - panelH * 5; y < rail; y += panelH) {
    for (let x = wall - panelW * 0.4; x < w; x += panelW) {
      ctx.fillStyle = `rgba(${rng.next() < 0.5 ? '60,56,54' : '255,250,236'},${rng.next() * 0.075})`;
      ctx.fillRect(x, y, panelW, panelH);
    }
  }
  blotches(ctx, rng, w, rail, (w * rail) / 9000, tall ? 60 : 95, ['rgba(255,250,235,0.09)', 'rgba(70,64,60,0.07)', 'rgba(120,104,82,0.06)']);
  for (let y = rail - panelH * 5; y < rail; y += panelH) {
    ctx.fillStyle = 'rgba(50,46,46,0.34)';
    ctx.fillRect(0, y, w, 1.5);
    ctx.fillStyle = 'rgba(255,252,240,0.4)';
    ctx.fillRect(0, y + 1.5, w, 1);
  }
  for (let x = wall - panelW * 0.4; x < w; x += panelW) {
    ctx.fillStyle = 'rgba(50,46,46,0.3)';
    ctx.fillRect(x, 0, 1.5, rail);
    ctx.fillStyle = 'rgba(255,252,240,0.34)';
    ctx.fillRect(x + 1.5, 0, 1, rail);
    for (let y = rail - panelH * 5; y < rail; y += panelH) {
      for (const [dx, dy] of [[0.18, 0.24], [0.82, 0.24], [0.18, 0.76], [0.82, 0.76]]) {
        // 牆上那排小字的位置不打洞，不然看不清楚
        if (Math.abs(x + dx * panelW - l.rows.x - l.rows.label * 0.42) < l.rows.label * 0.56 && y > l.rows.y - panelH) continue;
        hole(ctx, x + dx * panelW, y + dy * panelH, tall ? 4 : 5.5);
        if (rng.next() < 0.45) drip(ctx, rng, x + dx * panelW, y + dy * panelH + 5, 20 + rng.next() * 70, 'rgba(74,62,54,0.16)');
      }
    }
  }
  for (let i = 0; i < w / 60; i++) drip(ctx, rng, rng.next() * w, 0, 40 + rng.next() * rail * 0.45, 'rgba(62,58,58,0.10)');

  // 太陽在右上方，鷹架的影子斜斜落在牆上
  ctx.strokeStyle = 'rgba(58,52,66,0.13)';
  ctx.lineWidth = tall ? 9 : 15;
  const lean = rail * 0.34;
  for (let i = -1; i < 5; i++) {
    const x = w * (tall ? 0.42 : 0.3) * i + w * 0.16;
    line(ctx, x + lean, -20, x - 20, rail + 20);
  }
  ctx.lineWidth = tall ? 7 : 11;
  for (const y of [0.2, 0.62]) line(ctx, -20, rail * y + 40, w + 20, rail * y - 40);

  speckle(ctx, grain(rng, 0.12), w, rail);
  // 牆腳比較髒
  const dirt = ctx.createLinearGradient(0, rail - 90, 0, rail);
  dirt.addColorStop(0, 'rgba(50,42,38,0)');
  dirt.addColorStop(1, 'rgba(50,42,38,0.32)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, rail - 90, w, 90);
  ctx.restore();

  paintFloor(ctx, l, rng);
  return canvas;
}

function line(ctx: Ctx, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function hole(ctx: Ctx, x: number, y: number, r: number) {
  ctx.fillStyle = 'rgba(255,252,240,0.5)';
  disc(ctx, x - 0.6, y + 1, r + 0.8);
  ctx.fillStyle = 'rgba(66,60,60,0.85)';
  disc(ctx, x, y, r);
  ctx.fillStyle = 'rgba(128,120,112,0.9)';
  disc(ctx, x - r * 0.18, y + r * 0.22, r * 0.66);
}

function disc(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drip(ctx: Ctx, rng: Rng, x: number, y: number, length: number, color: string) {
  const fade = ctx.createLinearGradient(0, y, 0, y + length);
  fade.addColorStop(0, color);
  fade.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  ctx.fillStyle = fade;
  ctx.fillRect(x - 1, y, 1.5 + rng.next() * 5, length);
}

/** 鋼軌與地面 */
function paintFloor(ctx: Ctx, l: Layout, rng: Rng) {
  const { w, h, rail, tall } = l;
  const beam = tall ? 20 : 26;
  const ground = ctx.createLinearGradient(0, rail, 0, h);
  ground.addColorStop(0, '#2b2728');
  ground.addColorStop(0.3, '#383233');
  ground.addColorStop(1, '#2a2627');
  ctx.fillStyle = ground;
  ctx.fillRect(0, rail, w, h - rail);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, rail, w, h - rail);
  ctx.clip();
  ctx.translate(0, rail);
  blotches(ctx, rng, w, h - rail, w / 26, 70, ['rgba(120,104,92,0.10)', 'rgba(10,8,12,0.16)']);
  speckle(ctx, grain(rng, 0.09), w, h - rail);
  ctx.restore();

  // H 型鋼側面：上翼板被磨得發亮
  const web = ctx.createLinearGradient(0, rail, 0, rail + beam);
  web.addColorStop(0, '#f4f3ee');
  web.addColorStop(0.1, '#cfd2d2');
  web.addColorStop(0.24, '#8f9497');
  web.addColorStop(0.25, '#4d4f55');
  web.addColorStop(0.75, '#5d5f64');
  web.addColorStop(0.76, '#9a9c9c');
  web.addColorStop(1, '#4a4a4d');
  ctx.fillStyle = web;
  ctx.fillRect(0, rail, w, beam);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(0, rail + beam, w, 5);
  for (let x = 30; x < w; x += tall ? 58 : 84) {
    ctx.fillStyle = '#2e2e33';
    disc(ctx, x, rail + beam * 0.5, beam * 0.13);
    ctx.fillStyle = '#8a8d90';
    disc(ctx, x + 0.6, rail + beam * 0.47, beam * 0.08);
  }
}

/** 左邊那面牆：水泥墩、警示斜紋、最外面一片讓人撞的鋼板 */
function paintPier(l: Layout, dpr: number): HTMLCanvasElement {
  const { wall, rail, tall } = l;
  const rng = createRng(5);
  const [canvas, ctx] = sheet(wall, rail, dpr);
  const plate = tall ? 6 : 13;
  const stripes = tall ? 0 : 26;
  const body = ctx.createLinearGradient(0, 0, wall, 0);
  body.addColorStop(0, '#6f6a67');
  body.addColorStop(1, '#8d8780');
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, wall, rail);
  blotches(ctx, rng, wall, rail, 24, 60, ['rgba(255,250,235,0.08)', 'rgba(40,34,36,0.12)']);

  ctx.save();
  ctx.beginPath();
  ctx.rect(wall - plate - stripes, 0, stripes, rail);
  ctx.clip();
  ctx.fillStyle = '#f0b41c';
  ctx.fillRect(0, 0, wall, rail);
  ctx.fillStyle = INK;
  for (let y = -40; y < rail + 60; y += 40) {
    ctx.beginPath();
    ctx.moveTo(wall - plate - stripes, y);
    ctx.lineTo(wall - plate, y - stripes);
    ctx.lineTo(wall - plate, y - stripes + 20);
    ctx.lineTo(wall - plate - stripes, y + 20);
    ctx.fill();
  }
  // 掉漆
  ctx.fillStyle = '#8d8780';
  for (let i = 0; i < 90; i++) ctx.fillRect(wall - plate - stripes + rng.next() * stripes, rng.next() * rail, 1 + rng.next() * 4, 1 + rng.next() * 3);
  ctx.restore();

  const steel = ctx.createLinearGradient(wall - plate, 0, wall, 0);
  steel.addColorStop(0, '#5f6469');
  steel.addColorStop(0.5, '#9ea4a8');
  steel.addColorStop(1, '#eef0ee');
  ctx.fillStyle = steel;
  ctx.fillRect(wall - plate, 0, plate, rail);
  speckle(ctx, grain(rng, 0.14), wall, rail);
  return canvas;
}

/* ---------------- 鋼塊 ---------------- */

interface Sprite {
  canvas: HTMLCanvasElement;
  /** 正面左上角在圖裡的位置 */
  ox: number;
  oy: number;
  w: number;
  h: number;
}

const depthOf = (size: number) => Math.min(Math.max(size * 0.1, 7), 34);

/** 斜上方看過去的方塊外框：正面、頂面、右側面 */
function solid(size: number, dpr: number, face: string, top: string, side: string): [Sprite, Ctx] {
  const d = depthOf(size);
  const rise = d * 0.62;
  const [canvas, ctx] = sheet(size + d + 2, size + rise + 2, dpr);
  ctx.translate(1, rise + 1);
  const sun = ctx.createLinearGradient(0, -rise, 0, size);
  sun.addColorStop(0, side);
  sun.addColorStop(1, top);
  ctx.fillStyle = sun;
  poly(ctx, [[size, 0], [size + d, -rise], [size + d, size - rise], [size, size]]);
  ctx.fillStyle = top;
  poly(ctx, [[0, 0], [d, -rise], [size + d, -rise], [size, 0]]);
  ctx.fillStyle = face;
  ctx.fillRect(0, 0, size, size);
  return [{ canvas, ox: 1, oy: rise + 1, w: size + d + 2, h: size + rise + 2 }, ctx];
}

function poly(ctx: Ctx, points: number[][]) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function paintSmall(size: number, dpr: number): Sprite {
  const [sprite, ctx] = solid(size, dpr, '#aeb6ba', '#e9eeee', '#f6f7f3');
  const rng = createRng(3);
  const shine = ctx.createLinearGradient(0, 0, size, size);
  shine.addColorStop(0, '#dfe5e6');
  shine.addColorStop(0.42, '#a4adb2');
  shine.addColorStop(0.5, '#c9d0d2');
  shine.addColorStop(1, '#7d868c');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, size, size);
  // 銑刀留下的橫紋
  for (let y = 0; y < size; y += 1) {
    ctx.fillStyle = `rgba(${rng.next() < 0.5 ? '255,255,255' : '40,48,56'},${rng.next() * 0.16})`;
    ctx.fillRect(0, y, size, 1);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.fillStyle = INK;
  oneKilo(ctx, size);
  return sprite;
}

function paintBig(l: Layout, level: number, dpr: number): Sprite {
  const size = l.big[level];
  const rng = createRng(100 + level);
  const [sprite, ctx] = solid(size, dpr, '#94402b', '#c4684a', '#d98660');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  ctx.clip();

  // 紅丹漆：滾筒一道一道刷過，厚薄不一
  const coat = ctx.createLinearGradient(size, 0, 0, size);
  coat.addColorStop(0, '#a84a31');
  coat.addColorStop(0.5, '#93402b');
  coat.addColorStop(1, '#7a3122');
  ctx.fillStyle = coat;
  ctx.fillRect(0, 0, size, size);
  const roller = 26;
  for (let x = 0; x < size; x += roller) {
    ctx.fillStyle = `rgba(${rng.next() < 0.5 ? '40,10,8' : '232,140,104'},${rng.next() * 0.12})`;
    ctx.fillRect(x, 0, roller, size);
    ctx.fillStyle = 'rgba(40,10,8,0.12)';
    ctx.fillRect(x, 0, 1, size);
  }
  blotches(ctx, rng, size, size, 8 + size / 14, 24 + size * 0.12, ['rgba(228,136,100,0.13)', 'rgba(46,14,12,0.14)', 'rgba(196,86,50,0.12)']);

  // 大塊的是一片一片鋼板焊起來的，焊道間距固定，越大塊焊道越多，才看得出有多大
  const plate = 236;
  if (size > plate) {
    for (let y = size - plate * 0.94; y > 30; y -= plate) weld(ctx, rng, 0, y, size, y);
    for (let x = plate * 1.3; x < size - 30; x += plate * 1.3) weld(ctx, rng, x, size, x, 0);
  }
  // 撞掉的漆露出鐵色，邊角最多
  for (let i = 0; i < 26 + size * 0.28; i++) {
    const edge = rng.next() < 0.7;
    const x = edge ? (rng.next() < 0.6 ? rng.next() ** 3 * size * 0.1 : size - rng.next() ** 3 * size * 0.06) : rng.next() * size;
    const y = rng.next() * size;
    ctx.fillStyle = rng.next() < 0.6 ? 'rgba(168,166,160,0.85)' : 'rgba(58,24,18,0.7)';
    ctx.fillRect(x, y, 1 + rng.next() * 5, 1 + rng.next() * 3);
  }
  const grime = ctx.createLinearGradient(0, size * 0.72, 0, size);
  grime.addColorStop(0, 'rgba(34,18,18,0)');
  grime.addColorStop(1, 'rgba(34,18,18,0.34)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, grain(rng, 0.13), size, size);
  ctx.restore();

  // 亮邊
  ctx.fillStyle = 'rgba(255,214,186,0.55)';
  ctx.fillRect(0, 0, size, Math.max(1.4, size * 0.006));
  ctx.fillStyle = 'rgba(30,8,8,0.4)';
  ctx.fillRect(0, 0, Math.max(1.4, size * 0.005), size);

  // 貼到牆邊時，畫面上看得到多寬、上面被看板蓋掉多少；字和 101 都要排在看得到的地方
  const span = Math.min(size, l.w - l.wall - l.small);
  const covered = Math.max(0, l.board.y + l.board.h - (l.rail - size));
  stencils(ctx, level, size, span, covered, dpr);
  return sprite;
}

function weld(ctx: Ctx, rng: Rng, x1: number, y1: number, x2: number, y2: number) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const flat = y1 === y2;
  for (let i = 0; i < length; i += 3) {
    const x = flat ? x1 + i : x1 + rng.next() - 0.5;
    const y = flat ? y1 + rng.next() - 0.5 : y1 - (y1 - y2) * (i / length);
    ctx.fillStyle = 'rgba(46,14,12,0.5)';
    disc(ctx, x, y + 1.2, 2.6);
    ctx.fillStyle = 'rgba(206,112,82,0.55)';
    disc(ctx, x, y - 0.5, 1.9);
  }
}

/** 白漆噴的重量與同比例剪影。先畫在另一張再扣掉一些小點，才像噴上去的 */
function stencils(ctx: Ctx, level: number, size: number, span: number, covered: number, dpr: number) {
  const rng = createRng(40 + level);
  const [layer, paint] = sheet(size, size, dpr);
  const [number, unit] = WEIGHT[level];
  paint.fillStyle = CHALK;
  paint.textBaseline = 'alphabetic';

  if (level === 0) oneKilo(paint, size);
  else {
    const pad = size * 0.08;
    const towerX = span - TOWER_WIDE * size - 14;
    const wide = number.length * PITCH + 0.08 + unit.length * 0.52;
    const room = (level === MAX_LEVEL ? towerX : span) - pad * 1.4;
    const big = Math.min(size * [0, 0.42, 0.38, 0.34, 0.36, 0.27, 0.32][level], level === 1 ? Infinity : room / wide);
    // 最大的兩塊比看板還高，字要寫在看板下面才看得到
    const base = level < 5 ? covered + pad + big * 0.76 : size * (level === 5 ? 0.76 : 0.93);
    const after = cutDigits(paint, number, pad, base, big);
    const small = level === 1 ? size * 0.21 : big * 0.52;
    if (level === 1) cutText(paint, unit, pad, base + small * 1.15, small);
    else cutText(paint, unit, pad + after + big * 0.08, base, small);
    silhouettes(paint, level, size, towerX);
  }

  paint.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < size * size * 0.012; i++) {
    paint.globalAlpha = rng.next() * 0.55;
    const r = 0.4 + rng.next() * 1.1;
    paint.fillRect(rng.next() * size, rng.next() * size, r, r);
  }
  ctx.globalAlpha = 0.92;
  ctx.drawImage(layer, 0, 0, size, size);
  ctx.globalAlpha = 1;
}

function oneKilo(ctx: Ctx, size: number) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${size * 0.6}px ${FONT.digits}`;
  ctx.fillText('1', size * 0.5, size * 0.57);
  ctx.font = `${size * 0.23}px ${FONT.gothic}`;
  ctx.fillText('公斤', size * 0.5, size * 0.85);
  ctx.textAlign = 'left';
}

/** 字模的縫開在哪（佔字寬的比例）。1 沒有封閉的洞，不用開 */
const CUT: Record<string, number> = { 0: 0.5, 2: 0.5, 3: 0.44, 4: 0.36, 5: 0.5, 6: 0.5, 7: 0.42, 8: 0.5, 9: 0.5 };
/** 數字的字距（相對於字高），固定寬才排得成階梯 */
const PITCH = 0.475;

/** 噴漆字模的數字，回傳總寬。shift 是第一個字後面多空多少（放小數點） */
function cutDigits(ctx: Ctx, text: string, x: number, y: number, size: number, shift = 0): number {
  ctx.font = `${size}px ${FONT.digits}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const step = size * PITCH;
  [...text].forEach((ch, i) => {
    const left = x + step * i + (i ? shift : 0);
    const cut = CUT[ch];
    if (cut === undefined) {
      ctx.fillText(ch, left + step / 2, y);
      return;
    }
    // 用裁切留縫，不用擦的，才不會擦到底下的牆
    const slit = size * 0.045;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left - step * 0.2, y - size, step * (cut + 0.2) - slit / 2, size * 1.2);
    ctx.rect(left + step * cut + slit / 2, y - size, step * (1.2 - cut), size * 1.2);
    ctx.clip();
    ctx.fillText(ch, left + step / 2, y);
    ctx.restore();
  });
  ctx.textAlign = 'left';
  return step * text.length + shift;
}

/** 黑體字切一道細縫，變成噴漆字模（會擦掉底下的東西，只能畫在自己的一層） */
function cutText(ctx: Ctx, text: string, x: number, y: number, size: number) {
  ctx.font = `${size}px ${FONT.gothic}`;
  ctx.fillText(text, x, y);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < text.length; i++) ctx.fillRect(x + size * (i + 0.49), y - size, Math.max(1, size * 0.045), size * 1.2);
  ctx.restore();
}

/** 剪影畫在同一個比例尺上：鋼塊邊長是真的幾公尺，旁邊的東西就畫幾公尺高 */
const THINGS: Record<number, { h: number; draw: (ctx: Ctx, h: number) => number }[]> = {
  1: [{ h: 0.21, draw: bottle }],
  2: [{ h: 0.7, draw: cone }],
  3: [{ h: 1.7, draw: person }],
  4: [{ h: 1.7, draw: person }, { h: 10.5, draw: townhouse }],
  5: [{ h: 10.5, draw: townhouse }],
  6: [{ h: 508, draw: tower }],
};

function silhouettes(ctx: Ctx, level: number, size: number, towerX: number) {
  const px = size / steelSide(ratioOf(level));
  let x = size * [0, 0.72, 0.56, 0.08, 0.08, 0.08, 0.08][level];
  for (const { h, draw } of THINGS[level] ?? []) {
    ctx.save();
    ctx.translate(draw === tower ? towerX : x, size);
    x += draw(ctx, h * px) + size * 0.03;
    ctx.restore();
  }
}

/** 以下每個都站在 y = 0，往上長 h，回傳寬度 */
function bottle(ctx: Ctx, h: number) {
  const w = h * 0.3;
  ctx.fillRect(w * 0.33, -h, w * 0.34, h * 0.07);
  ctx.beginPath();
  ctx.moveTo(w * 0.36, -h * 0.91);
  ctx.lineTo(w * 0.64, -h * 0.91);
  ctx.quadraticCurveTo(w, -h * 0.78, w, -h * 0.64);
  ctx.lineTo(w, 0);
  ctx.lineTo(0, 0);
  ctx.lineTo(0, -h * 0.64);
  ctx.quadraticCurveTo(0, -h * 0.78, w * 0.36, -h * 0.91);
  ctx.fill();
  ctx.clearRect(0, -h * 0.5, w, h * 0.035);
  ctx.clearRect(0, -h * 0.26, w, h * 0.035);
  return w;
}

function cone(ctx: Ctx, h: number) {
  const w = h * 0.55;
  ctx.fillRect(0, -h * 0.07, w, h * 0.07);
  for (const [a, b] of [[0.1, 0.36], [0.42, 0.62], [0.68, 1]]) {
    const at = (t: number) => (w / 2) * 0.76 * (1 - t * 0.86);
    poly(ctx, [[w / 2 - at(a), -h * a], [w / 2 + at(a), -h * a], [w / 2 + at(b), -h * b], [w / 2 - at(b), -h * b]]);
  }
  return w;
}

function person(ctx: Ctx, h: number) {
  const w = h * 0.34;
  disc(ctx, w / 2, -h * 0.9, h * 0.085);
  ctx.beginPath();
  ctx.roundRect(w * 0.1, -h * 0.79, w * 0.8, h * 0.14, h * 0.05);
  ctx.fill();
  ctx.fillRect(w * 0.1, -h * 0.72, w * 0.16, h * 0.3);
  ctx.fillRect(w * 0.74, -h * 0.72, w * 0.16, h * 0.3);
  ctx.fillRect(w * 0.31, -h * 0.72, w * 0.38, h * 0.3);
  ctx.fillRect(w * 0.31, -h * 0.4, w * 0.165, h * 0.4);
  ctx.fillRect(w * 0.525, -h * 0.4, w * 0.165, h * 0.4);
  return w;
}

/** 三樓半的透天厝，頂樓有加蓋和水塔 */
function townhouse(ctx: Ctx, h: number) {
  const w = h * 0.44;
  ctx.fillRect(0, -h * 0.84, w, h * 0.84);
  ctx.fillRect(w * 0.42, -h * 0.94, w * 0.58, h * 0.1);
  ctx.beginPath();
  ctx.roundRect(w * 0.08, -h, w * 0.24, h * 0.13, w * 0.04);
  ctx.fill();
  ctx.fillRect(w * 0.12, -h * 0.88, w * 0.03, h * 0.06);
  ctx.fillRect(w * 0.25, -h * 0.88, w * 0.03, h * 0.06);
  if (h > 24) {
    for (const y of [0.76, 0.52, 0.28]) {
      ctx.clearRect(w * 0.12, -h * y, w * 0.32, h * 0.11);
      ctx.clearRect(w * 0.56, -h * y, w * 0.32, h * 0.11);
      ctx.clearRect(0, -h * (y - 0.14), w, h * 0.012);
    }
    ctx.clearRect(w * 0.12, -h * 0.13, w * 0.5, h * 0.13);
  }
  return w;
}

/** 101 的寬是高的幾分之幾 */
const TOWER_WIDE = 0.16;
/** 台北 101：裙樓、八節竹節、塔尖 */
function tower(ctx: Ctx, h: number) {
  const w = h * TOWER_WIDE;
  const mid = w / 2;
  const slab = (y: number, y2: number, low: number, high: number) =>
    poly(ctx, [[mid - low * w, -h * y], [mid + low * w, -h * y], [mid + high * w, -h * y2], [mid - high * w, -h * y2]]);
  slab(0, 0.21, 0.5, 0.35);
  for (let i = 0; i < 8; i++) {
    const y = 0.222 + i * 0.0735;
    slab(y, y + 0.063, 0.29, 0.385);
  }
  slab(0.812, 0.845, 0.24, 0.24);
  slab(0.852, 0.882, 0.17, 0.13);
  slab(0.888, 1, 0.045, 0.012);
  return w;
}

/* ---------------- 看板 ---------------- */

export interface BoardArt {
  canvas: HTMLCanvasElement;
  /** 七個滾輪的位置（相對於看板左上角） */
  drums: Box[];
  strip: Box;
}

const DRUMS = MAX_LEVEL + 1;

/** 工安看板的底：綠底白字、白琺瑯、鏽掉的螺絲孔。滾輪上的數字每一幀另外畫 */
function paintBoard(l: Layout, dpr: number): BoardArt {
  const { w, h } = l.board;
  const rng = createRng(9);
  const [canvas, ctx] = sheet(w, h, dpr);
  const head = h * 0.2;
  const r = h * 0.035;

  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, r);
  ctx.clip();
  const enamel = ctx.createLinearGradient(w, 0, 0, h);
  enamel.addColorStop(0, '#fffdf4');
  enamel.addColorStop(1, '#e7e1d1');
  ctx.fillStyle = enamel;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0c7a4b';
  ctx.fillRect(0, 0, w, head);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, 0, w, 2);

  // 綠十字
  const cx = head * 0.85;
  ctx.fillStyle = '#fffdf4';
  disc(ctx, cx, head / 2, head * 0.33);
  ctx.fillStyle = '#0c7a4b';
  ctx.fillRect(cx - head * 0.07, head * 0.28, head * 0.14, head * 0.44);
  ctx.fillRect(cx - head * 0.22, head * 0.43, head * 0.44, head * 0.14);
  ctx.fillStyle = '#fffdf4';
  ctx.textBaseline = 'middle';
  ctx.font = `${head * 0.52}px ${FONT.gothic}`;
  spaced(ctx, '安全第一', cx + head * 0.62, head * 0.54, head * 0.16);
  ctx.textAlign = 'right';
  ctx.font = `${head * 0.42}px ${FONT.gothic}`;
  ctx.fillText('這一趟撞了', w - head * 0.5, head * 0.54);
  ctx.textAlign = 'left';

  const pad = w * 0.028;
  const tail = h * 0.26;
  const strip = { x: pad, y: h - h * 0.19, w: w - pad * 2, h: h * 0.14 };
  const top = head + h * 0.055;
  const drumH = strip.y - top - h * 0.045;
  const room = w - pad * 2 - tail;
  const gap = room * 0.018;
  const drumW = (room - gap * (DRUMS - 1)) / DRUMS;
  const drums = Array.from({ length: DRUMS }, (_, i) => ({ x: pad + i * (drumW + gap), y: top, w: drumW, h: drumH }));
  ctx.fillStyle = 'rgba(40,34,30,0.35)';
  for (const d of drums) ctx.fillRect(d.x - 2, d.y - 2, d.w + 4, d.h + 4);

  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${tail * 0.66}px ${FONT.gothic}`;
  ctx.fillText('下', w - pad - tail * 0.44, top + drumH - tail * 0.08);
  ctx.textAlign = 'left';

  // 鏽和刮痕
  for (const [x, y] of [[0.018, 0.94], [0.982, 0.94], [0.018, 0.06], [0.982, 0.06]]) {
    ctx.fillStyle = 'rgba(134,74,36,0.35)';
    drip(ctx, rng, w * x, h * y, h * 0.1, 'rgba(134,74,36,0.35)');
    ctx.fillStyle = '#8f8a80';
    disc(ctx, w * x, h * y, h * 0.02);
    ctx.fillStyle = '#4c4844';
    ctx.fillRect(w * x - h * 0.014, h * y - 0.7, h * 0.028, 1.4);
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = rng.next() < 0.5 ? 'rgba(134,74,36,0.35)' : 'rgba(80,74,68,0.22)';
    const side = rng.next() < 0.5;
    ctx.fillRect(side ? rng.next() * w : rng.next() < 0.5 ? rng.next() * 4 : w - rng.next() * 5, side ? h - rng.next() * 4 : rng.next() * h, 1 + rng.next() * 6, 1 + rng.next() * 3);
  }
  speckle(ctx, grain(rng, 0.05), w, h);
  return { canvas, drums, strip };
}

function spaced(ctx: Ctx, text: string, x: number, y: number, gap: number) {
  for (const ch of text) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + gap;
  }
}

/** 紅色的驗收章，印泥沒沾勻 */
function paintSeal(w: number, dpr: number): HTMLCanvasElement {
  const rng = createRng(63);
  const h = w * 0.5;
  const [canvas, ctx] = sheet(w, h, dpr);
  ctx.strokeStyle = ctx.fillStyle = '#c3200f';
  ctx.lineWidth = w * 0.028;
  ctx.beginPath();
  ctx.roundRect(w * 0.02, w * 0.02, w * 0.96, h - w * 0.04, w * 0.035);
  ctx.stroke();
  ctx.lineWidth = w * 0.008;
  ctx.beginPath();
  ctx.roundRect(w * 0.052, w * 0.052, w * 0.896, h - w * 0.104, w * 0.02);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${w * 0.208}px ${FONT.gothic}`;
  ctx.fillText('驗收合格', w / 2, h * 0.56);
  ctx.font = `${w * 0.078}px ${FONT.gothic}`;
  ctx.fillText('圓周率前七位', w / 2, h * 0.8);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < w * 9; i++) {
    ctx.globalAlpha = rng.next() * 0.8;
    const r = 0.5 + rng.next() ** 3 * 3.4;
    ctx.fillRect(rng.next() * w, rng.next() * h, r, r * (0.4 + rng.next()));
  }
  return canvas;
}

function drawSeal(ctx: Ctx, l: Layout, art: YardArt, size: number) {
  const { x, y, w } = l.seal;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.13);
  ctx.scale(size, size);
  ctx.globalAlpha = Math.min(0.9, 2.2 - size);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(art.seal, -w / 2, -w / 4, w, w / 2);
  ctx.restore();
}

/* ---------------- 一整套 ---------------- */

export interface YardArt {
  back: HTMLCanvasElement;
  pier: HTMLCanvasElement;
  small: Sprite;
  big(level: number): Sprite;
  board: BoardArt;
  seal: HTMLCanvasElement;
}

export function createYardArt(l: Layout, dpr: number): YardArt {
  const made = new Map<number, Sprite>();
  return {
    back: paintBack(l, dpr),
    pier: paintPier(l, dpr),
    small: paintSmall(l.small, dpr),
    board: paintBoard(l, dpr),
    seal: paintSeal(l.seal.w, dpr),
    big(level) {
      if (!made.has(level)) made.set(level, paintBig(l, level, dpr));
      return made.get(level)!;
    },
  };
}

/* ---------------- 每一幀 ---------------- */

export interface WallRow {
  /** 噴到哪了，0～1；0 是還沒噴 */
  spray: number;
  count: number;
  /** 小數點拍上去的大小：0 沒有，1 定位，超過 1 正在落下 */
  dot: number;
}

export interface YardState {
  level: number;
  /** 小的離牆、大的離牆（已扣小的寬度），公尺 */
  small: number;
  big: number;
  /** 離軌道幾 px（從天上掉下來的時候） */
  lift: number;
  /** 小的被震得跳起來幾 px */
  hop: number;
  /** 擠到看不出來在動時，畫面上抖幾 px */
  jitter: number;
  count: number;
  /** 看板的滾輪，個位在最前面；4.3 是 4 正要翻到 5 */
  wheels: number[];
  /** 每個滾輪糊掉的程度 0～1 */
  blur: number[];
  /** 看板上的小數點，同 WallRow.dot */
  dot: number;
  /** 看板晃幾度（弧度） */
  swing: number;
  rows: WallRow[];
  /** 下一排要補的，-1 是滿了 */
  next: number;
  /** 驗收章的大小，同 WallRow.dot */
  seal: number;
  time: number;
}

export function drawYard(ctx: Ctx, l: Layout, art: YardArt, s: YardState) {
  const { w, h, wall, rail } = l;
  ctx.drawImage(art.back, 0, 0, w, h);
  drawRows(ctx, l, s);
  if (s.seal > 0) drawSeal(ctx, l, art, s.seal);

  const bigX = wall + l.small + s.big * l.meter;
  const smallX = wall + s.small * l.meter + s.jitter;
  const bigSprite = art.big(s.level);
  const size = l.big[s.level];

  // 影子落在左後方的牆上：大的還沒到，影子先到
  ctx.fillStyle = 'rgba(40,32,48,0.34)';
  shadow(ctx, l, bigX, size, s.lift);
  shadow(ctx, l, smallX, l.small, s.hop);
  ctx.drawImage(art.pier, 0, 0, wall, rail);

  // 碰到軌道的地方暗一條
  const near = Math.max(0, 1 - s.lift / 120);
  ctx.fillStyle = `rgba(12,8,14,${0.5 * near})`;
  ctx.fillRect(bigX, rail - 1.5, size, 3);
  ctx.fillRect(smallX, rail - 1.5, l.small, 3);

  stamp(ctx, bigSprite, bigX, rail - size - s.lift);
  stamp(ctx, art.small, smallX, rail - l.small - s.hop);
}

function stamp(ctx: Ctx, sprite: Sprite, x: number, y: number) {
  ctx.drawImage(sprite.canvas, x - sprite.ox, y - sprite.oy, sprite.w, sprite.h);
}

function shadow(ctx: Ctx, l: Layout, x: number, size: number, lift: number) {
  const dx = Math.min(size * 0.3, 130);
  const dy = Math.min(size * 0.1, 40);
  const foot = l.rail - lift;
  // 吊在半空中時影子是完整一塊，落地後下緣被地面切平
  const low = Math.min(foot + dy, l.rail);
  poly(ctx, [[x, foot - size], [x - dx, foot - size + dy], [x - dx, low], [x + size - dx, low], [x + size, foot], [x + size, foot - size]]);
}

/** 牆上噴的成績。數字等寬排，才會長成一個階梯 */
function drawRows(ctx: Ctx, l: Layout, s: YardState) {
  const { x, y, pitch, size, label } = l.rows;
  const step = size * PITCH;
  ctx.textBaseline = 'alphabetic';
  s.rows.forEach((row, i) => {
    const base = y + pitch * (i + 0.86);
    const waiting = row.spray <= 0;
    // 還沒撞的那幾排先畫好空格，正要填的那一排會呼吸
    ctx.globalAlpha = !waiting ? 1 : i === s.next ? 0.75 + 0.25 * Math.sin(s.time * 3.4) : 0.45;
    ctx.fillStyle = 'rgba(35,33,43,0.86)';
    ctx.font = `${l.tall ? 13 : Math.max(15, size * 0.21)}px ${FONT.gothic}`;
    ctx.fillText(TIMES[i], x, base - size * 0.04);
    const left = x + label;
    if (waiting) {
      for (let k = 0; k <= i; k++) ctx.fillRect(left + step * (k + 0.13), base - 3, step * 0.74, 3.5);
      ctx.globalAlpha = 1;
      return;
    }
    const text = String(row.count);
    const dotted = row.dot > 0 && text.length > 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 10, base - size, (step * (text.length + 0.4) + 14) * Math.min(row.spray, 1), size * 1.3);
    ctx.clip();
    // 噴漆外圈的霧
    ctx.shadowColor = 'rgba(35,33,43,0.5)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = INK;
    cutDigits(ctx, text, left, base, size, dotted ? size * 0.13 * Math.min(row.dot, 1) : 0);
    ctx.restore();
    if (dotted) point(ctx, left + step + size * 0.065, base - size * 0.06, size * 0.088, row.dot);
  });
  ctx.textAlign = 'left';
}

function point(ctx: Ctx, x: number, y: number, r: number, dot: number) {
  ctx.fillStyle = RED;
  ctx.globalAlpha = Math.min(1, 2.4 - dot);
  disc(ctx, x, y, r * dot);
  ctx.globalAlpha = 1;
}

/** 看板最後畫，永遠在鋼塊前面 */
export function drawBoard(ctx: Ctx, l: Layout, art: YardArt, s: YardState, strip: { text: string; faint?: string }) {
  const { board } = l;
  const mid = board.x + board.w / 2;
  ctx.save();
  ctx.translate(mid, 0);
  ctx.rotate(s.swing);
  ctx.translate(-mid, 0);

  for (const side of [0.14, 0.86]) chain(ctx, board.x + board.w * side, -20, board.y + 6);
  ctx.save();
  ctx.shadowColor = 'rgba(30,24,36,0.42)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetX = -9;
  ctx.shadowOffsetY = 11;
  ctx.drawImage(art.board.canvas, board.x, board.y, board.w, board.h);
  ctx.restore();

  ctx.translate(board.x, board.y);
  const text = String(s.count);
  const { drums } = art.board;
  drums.forEach((d, i) => {
    const place = drums.length - 1 - i;
    drum(ctx, d, s.wheels[place], place < text.length, s.blur[place]);
  });
  if (s.dot > 0 && text.length > 1) {
    const d = drums[drums.length - text.length];
    point(ctx, d.x + d.w * 1.01, d.y + d.h * 0.9, d.h * 0.105, s.dot);
  }

  const { strip: b } = art.board;
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.font = `${b.h * 0.72}px ${FONT.gothic}`;
  ctx.fillText(strip.text, b.x + 2, b.y + b.h * 0.56);
  if (strip.faint) {
    const after = ctx.measureText(strip.text).width;
    ctx.fillStyle = '#8b857a';
    ctx.fillText(strip.faint, b.x + 2 + after, b.y + b.h * 0.56);
  }
  ctx.restore();
}

function drum(ctx: Ctx, d: Box, value: number, lit: boolean, blur: number) {
  const { x, y, w, h } = d;
  const face = ctx.createLinearGradient(0, y, 0, y + h);
  face.addColorStop(0, '#08080b');
  face.addColorStop(0.3, '#2b2a31');
  face.addColorStop(0.5, '#34333b');
  face.addColorStop(0.72, '#24232a');
  face.addColorStop(1, '#060608');
  ctx.fillStyle = face;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = lit ? '#fffaf0' : '#5b5963';
  ctx.font = `${h * 0.98}px ${FONT.digits}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const whole = Math.floor(value);
  const turn = value - whole;
  // 轉太快就疊幾個淡的，像看不清楚的樣子
  const ghosts = blur > 0.5 ? 3 : 1;
  ctx.globalAlpha = 1 / ghosts ** 0.7;
  for (let g = 0; g < ghosts; g++) {
    for (const next of [0, 1]) {
      const at = y + h * (0.86 + next - turn - g * 0.21);
      ctx.fillText(String((whole + next + g * 3) % 10), x + w / 2, at);
    }
  }
  ctx.restore();

  // 滾輪的弧面
  const curve = ctx.createLinearGradient(0, y, 0, y + h);
  curve.addColorStop(0, 'rgba(0,0,0,0.72)');
  curve.addColorStop(0.2, 'rgba(0,0,0,0)');
  curve.addColorStop(0.8, 'rgba(0,0,0,0)');
  curve.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.fillStyle = curve;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(x, y + h * 0.3, w, h * 0.09);
}

function chain(ctx: Ctx, x: number, y1: number, y2: number) {
  ctx.lineWidth = 2.4;
  for (let y = y2, i = 0; y > y1; y -= 9, i++) {
    ctx.strokeStyle = i % 2 ? '#4b4a4e' : '#77777a';
    ctx.beginPath();
    if (i % 2) ctx.ellipse(x, y - 4, 1.2, 6, 0, 0, Math.PI * 2);
    else ctx.ellipse(x, y - 4, 3.6, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}
