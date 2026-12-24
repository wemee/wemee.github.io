/**
 * 一塊切開的土。只管畫，誰站哪裡、線在哪裡由 layout.ts 決定。純函式，不碰 DOM，可以在 node 裡直接畫出來看。
 */
import { EXTRA } from './time';
import { drawMushroom, heightOf, type Face } from './mushrooms';

type G = CanvasRenderingContext2D;

export const MIN = 60;
const HOUR = 3600;
/** 每一層土的底是哪個時間 */
export const LAYERS: { at: number; label: string; color: string }[] = [
  { at: EXTRA, label: '5 分', color: '#5d3826' },
  { at: 15 * MIN, label: '15 分', color: '#4c2d21' },
  { at: 30 * MIN, label: '30 分', color: '#3d241e' },
  { at: HOUR, label: '1 小時', color: '#301d1d' },
  { at: 3 * HOUR, label: '3 小時', color: '#261a21' },
  { at: 10 * HOUR, label: '10 小時', color: '#1c1a2b' },
];
const DEEP = '#1c1a2b';
export const RULE = '最後 5 分鐘：舊的沒了，新的在路上';

/** 固定的亂數：同一個 n 永遠同一個值 */
export const noise = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const wave = (x: number, seed: number) =>
  Math.sin(x * 0.011 + seed * 1.7) * 0.55 + Math.sin(x * 0.027 + seed * 4.1) * 0.3 + Math.sin(x * 0.061 + seed) * 0.15;

export interface Land {
  width: number;
  height: number;
  /** 地面的 y */
  ground: number;
  /** LAYERS 每條線的 y */
  lines: number[];
  /** 看得到的土到這裡為止，下面被鍵盤或按鈕蓋住 */
  limit: number;
}

export interface Sprite {
  kind: number;
  /** 腳底中心 */
  x: number;
  y: number;
  /** 全開時的高度（px） */
  size: number;
  open: number;
  face: Face;
  look?: { x: number; y: number };
  /** >1 拉長、<1 壓扁 */
  stretch?: number;
  lean?: number;
  /** 在地面下才有洞和菌絲 */
  buried: boolean;
  /** 在空中，腳邊沒有土 */
  airborne?: boolean;
  seed: number;
}

export interface Bump {
  x: number;
  /** 地面被頂起來多高（px） */
  lift: number;
  wide: number;
}

export interface Clod {
  x: number;
  y: number;
  size: number;
  turn: number;
  color: string;
  alpha: number;
}

export interface Scene {
  land: Land;
  sprites: Sprite[];
  bumps: Bump[];
  clods?: Clod[];
  /** 震動 */
  shake?: { x: number; y: number };
  /** 在 5 分鐘那條線上寫出整句規則 */
  rule?: boolean;
  /** 尺的左邊界 */
  ruler: number;
  font: string;
}

export function surfaceAt(x: number, land: Land, bumps: Bump[]): number {
  let y = land.ground + wave(x, 9) * 3;
  for (const b of bumps) y -= b.lift * Math.exp(-(((x - b.x) / b.wide) ** 2));
  return y;
}

function surface(g: G, land: Land, bumps: Bump[]): void {
  g.beginPath();
  g.moveTo(-20, land.height + 20);
  for (let x = -20; x <= land.width + 26; x += 6) g.lineTo(x, surfaceAt(x, land, bumps));
  g.lineTo(land.width + 26, land.height + 20);
  g.closePath();
}

/** 埋在土裡、早就沒人找的東西。只比土亮一點點 */
const LOST: { path: string; at: number; x: number; turn: number; scale: number }[] = [
  // 骨頭
  { path: 'M-26-5C-34-14-44-6-39 0-44 6-34 14-26 5H26C34 14 44 6 39 0 44-6 34-14 26-5Z', at: 0.74, x: 0.83, turn: -0.35, scale: 0.8 },
  // 鑰匙
  { path: 'M-14 0A13 13 0 1 0-14 1H8V9H14V1H20V11H26V1H32V-5H-14.6ZM-32-2A5 5 0 1 1-22-2 5 5 0 1 1-32-2Z', at: 0.52, x: 0.6, turn: 0.5, scale: 0.72 },
  // 菊石
  { path: 'M0-24A24 24 0 1 1-24 0C-24-14-12-19-3-17A17 17 0 1 0 15 0C15-9 7-12 2-11A10 10 0 1 0 9 0C9-3 6-5 4-4A4 4 0 1 1-1-3C1-8 13-9 15 0A15.5 15.5 0 1 1 0-15.5C-14-16-20-6-20 0A20 20 0 1 0 0-20Z', at: 0.9, x: 0.32, turn: 0.4, scale: 1.05 },
  // 一隻雨鞋
  { path: 'M-18-31H8V-24H-18ZM-16-21H6V-3C6 4 13 5 21 7 30 9 34 14 34 20H-16ZM-17 23H35C35 27 33 29 30 29H2L0 26H-5V31H-17Z', at: 0.64, x: 0.14, turn: -0.5, scale: 0.92 },
];
const lost = new Map<string, Path2D>();

export function drawScene(g: G, scene: Scene): void {
  const { land, sprites, bumps, clods = [], shake = { x: 0, y: 0 }, ruler } = scene;
  g.save();
  g.translate(shake.x, shake.y);

  surface(g, land, bumps);
  g.fillStyle = LAYERS[0].color;
  g.fill();

  g.save();
  surface(g, land, bumps);
  g.clip();
  strata(g, land, ruler);
  buriedThings(g, land);
  // 菇一多，絲會纏在字後面，要淡一點
  const faint = Math.min(1, 6 / sprites.length);
  for (const s of sprites) if (s.buried) hyphae(g, s, land, faint);
  g.restore();

  turf(g, land, bumps);
  rulerText(g, scene);

  for (const s of sprites) if (s.buried) burrow(g, s, surfaceAt(s.x, land, bumps));
  for (const b of bumps) if (b.lift > 2) cracks(g, b, land, bumps);
  for (const s of sprites) if (s.buried) sprite(g, s);
  for (const s of sprites) if (!s.buried && !s.airborne) mound(g, s, false);
  for (const s of sprites) if (!s.buried) sprite(g, s);
  for (const s of sprites) if (!s.buried && !s.airborne) mound(g, s, true);

  for (const c of clods) {
    g.save();
    g.globalAlpha = c.alpha;
    g.translate(c.x, c.y);
    g.rotate(c.turn);
    g.fillStyle = c.color;
    g.beginPath();
    g.moveTo(-c.size, -c.size * 0.3);
    g.lineTo(-c.size * 0.2, -c.size * 0.9);
    g.lineTo(c.size * 0.9, -c.size * 0.4);
    g.lineTo(c.size * 0.7, c.size * 0.6);
    g.lineTo(-c.size * 0.5, c.size * 0.8);
    g.fill();
    g.restore();
  }
  g.restore();
}

function strata(g: G, land: Land, ruler: number): void {
  // 靠近刻度的地方是平的，線才對得準；越往右越有起伏
  const flat = (x: number) => Math.min(1, Math.max(0, (x - ruler - 40) / 90));
  land.lines.forEach((y, i) => {
    if (y > land.height + 12) return;
    g.fillStyle = LAYERS[i + 1]?.color ?? DEEP;
    g.beginPath();
    g.moveTo(-20, land.height + 20);
    for (let x = -20; x <= land.width + 26; x += 12) g.lineTo(x, y + wave(x, i + 1) * 4 * flat(x));
    g.lineTo(land.width + 26, land.height + 20);
    g.fill();
  });

  // 小石頭：剪紙一樣的平面
  const count = Math.round((land.width * (land.height - land.ground)) / 5200);
  for (let i = 0; i < count; i++) {
    const t = noise(i * 3.1);
    const x = noise(i * 7.7) * land.width;
    const y = land.ground + 16 + t * (land.height - land.ground - 16);
    const r = 2 + noise(i * 1.9) ** 3 * 9;
    g.fillStyle = noise(i * 5.3) > 0.5 ? 'rgba(255,226,190,.075)' : 'rgba(0,0,0,.2)';
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + noise(i + k);
      const d = r * (0.75 + noise(i * 11 + k) * 0.45);
      g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d * 1.25, y + Math.sin(a) * d * 0.8);
    }
    g.fill();
  }
}

function buriedThings(g: G, land: Land): void {
  const deep = land.height - land.ground;
  if (deep < 260) return;
  for (const { path, at, x, turn, scale } of LOST) {
    if (!lost.has(path)) lost.set(path, new Path2D(path));
    g.save();
    g.translate(land.width * x, land.ground + deep * at);
    g.rotate(turn);
    g.scale(scale, scale);
    g.fillStyle = 'rgba(255,226,190,.1)';
    g.fill(lost.get(path)!, 'evenodd');
    g.restore();
  }
}

/** 從腳底往下長的白絲，走到哪、在哪分岔都由 seed 決定，所以菇往上爬時底下的絲不會跟著變 */
function hyphae(g: G, s: Sprite, land: Land, faint: number): void {
  const path = (y: number) => s.x + wave(y * 3.2, s.seed) * 16 * Math.min(1, Math.max(0, (y - s.y) / 60));
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = `rgba(255,240,214,${0.34 * faint})`;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(s.x, s.y - 3);
  for (let y = s.y; y < land.height + 10; y += 7) g.lineTo(path(y), y);
  g.stroke();

  g.lineWidth = 1.2;
  g.strokeStyle = `rgba(255,240,214,${0.22 * faint})`;
  const step = 26;
  for (let k = Math.ceil(s.y / step); k * step < land.height + 60; k++) {
    const n = noise(k * 3.3 + s.seed * 17);
    const y = k * step + n * 14;
    if (y < s.y + 4) continue;
    const side = noise(k + s.seed * 5) > 0.5 ? 1 : -1;
    const long = 18 + n * 46;
    let x = path(y);
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 1; i <= 7; i++) {
      x = path(y) + side * (long * i) / 7;
      g.lineTo(x, y + (i / 7) ** 1.6 * long * 0.75 + (noise(k * 7 + i + s.seed) - 0.5) * 6);
      if (i === 4) {
        g.lineTo(x + side * long * 0.22, y + long * 0.2);
        g.moveTo(x, y + (4 / 7) ** 1.6 * long * 0.75);
      }
    }
    g.stroke();
  }
}

function turf(g: G, land: Land, bumps: Bump[]): void {
  // 一層薄薄的草皮，加幾撮草
  g.beginPath();
  const right = land.width + 26;
  for (let x = -20; x <= right; x += 6) g[x === -20 ? 'moveTo' : 'lineTo'](x, surfaceAt(x, land, bumps) - 1.5);
  for (let x = right; x >= -20; x -= 6) g.lineTo(x, surfaceAt(x, land, bumps) + 5 + wave(x * 5, 3) * 2.4);
  g.closePath();
  g.fillStyle = '#2e6b41';
  g.fill();
  const tufts = Math.round(land.width / 44);
  for (let i = 0; i < tufts; i++) {
    const x = ((i + noise(i * 2.3)) / tufts) * land.width;
    const y = surfaceAt(x, land, bumps) + 1;
    for (let k = -1; k <= 1; k++) {
      const h = 6 + noise(i * 5 + k) * 8;
      g.beginPath();
      g.moveTo(x + k * 3 - 1.8, y);
      g.quadraticCurveTo(x + k * 3.4, y - h * 0.5, x + k * 6, y - h);
      g.quadraticCurveTo(x + k * 5, y - h * 0.4, x + k * 3 + 1.8, y);
      g.fill();
    }
  }
}

/** 每朵菇待在自己挖的洞裡，深色的菇在深色的土裡才看得見 */
function burrow(g: G, s: Sprite, roof: number): void {
  const h = (heightOf(s.kind, s.open) * s.size) / 100;
  const w = s.size * (0.3 + 0.2 * s.open) + 7;
  const top = Math.max(roof + 5, s.y - h - 7);
  g.fillStyle = 'rgba(16,8,10,.42)';
  g.beginPath();
  g.moveTo(s.x, s.y + 9);
  g.bezierCurveTo(s.x - w * 1.3, s.y + 9, s.x - w * 1.25, top, s.x, top);
  g.bezierCurveTo(s.x + w * 1.25, top, s.x + w * 1.3, s.y + 9, s.x, s.y + 9);
  g.fill();
}

function sprite(g: G, s: Sprite): void {
  const k = s.size / 100;
  const stretch = s.stretch ?? 1;
  g.save();
  g.translate(s.x, s.y);
  if (s.lean) g.rotate(s.lean);
  g.scale(k / Math.sqrt(stretch), k * stretch);
  drawMushroom(g, s.kind, s);
  g.restore();
}

/** 站在地上的菇腳邊的一堆土 */
function mound(g: G, s: Sprite, front: boolean): void {
  const w = s.size * 0.34;
  g.save();
  g.translate(s.x, s.y);
  g.fillStyle = front ? '#6b4330' : '#4c2d21';
  g.beginPath();
  if (front) {
    g.moveTo(-w, 7);
    g.bezierCurveTo(-w * 0.8, -4, -w * 0.4, -2, -w * 0.2, -5);
    g.bezierCurveTo(w * 0.2, -9, w * 0.5, 0, w * 0.7, -3);
    g.bezierCurveTo(w * 0.9, -4, w, 2, w * 1.1, 7);
  } else {
    g.ellipse(0, 2, w * 1.05, w * 0.3, 0, 0, Math.PI * 2);
  }
  g.fill();
  g.restore();
}

function cracks(g: G, b: Bump, land: Land, bumps: Bump[]): void {
  g.strokeStyle = 'rgba(16,8,10,.75)';
  g.lineCap = 'round';
  const long = Math.min(26, b.lift * 0.9);
  for (let i = -2; i <= 2; i++) {
    const x = b.x + i * b.wide * 0.3;
    let y = surfaceAt(x, land, bumps) + 1;
    g.lineWidth = Math.max(1, 3 - Math.abs(i) * 0.8);
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 1; k <= 3; k++) {
      y += (long / 3) * (1 - Math.abs(i) * 0.18);
      g.lineTo(x + i * k * 1.8 + (noise(i * 9 + k) - 0.5) * 9, y);
    }
    g.stroke();
  }
}

/** 字的中心就在線上。兩條線太近就只寫上面那條 */
function rulerText(g: G, { land, ruler, font, rule }: Scene): void {
  const size = ruler > 20 ? 14 : 12;
  g.font = `700 ${size}px ${font}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,238,214,.86)';
  let last = land.ground;
  land.lines.forEach((y, i) => {
    if (y < last + size * 1.35 || y > land.limit - size * 0.6) return;
    last = y;
    g.fillText(i === 0 && rule ? RULE : LAYERS[i].label, ruler, y + 1);
    g.fillRect(0, y - 1, ruler - 4, 2);
  });
}
