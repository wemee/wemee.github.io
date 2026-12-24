/** 帳篷、腳印、泥土、鏟子怎麼畫。座標是「步」，地面是 y = 0，地底下是負的 */
import { PAPER, PENS, YELLOW, noise, shade, type Plot, type Pt } from '@/lib/math/paper';
import { peak, type Roof, type Tent } from './mle';

const INK = PENS.ink.color;
const RED = PENS.red.color;
/** 沙地有多厚，正方形從它下面開始 */
export const SAND = 0.62;

/** 高度 h（頂的幾倍）的地方，帳篷半邊多寬 */
const half = (roof: Roof, width: number, k: number) => (roof === 'round' ? width * Math.sqrt(-2 * Math.log(k)) : -width * Math.log(k));

/** 帳篷。area 是布的份量：密度 1 畫成幾步高 */
export function drawTent(p: Plot, roof: Roof, tent: Tent, area: number, o: { alpha?: number; flap?: number } = {}): void {
  const { g } = p;
  const top = peak(roof, tent.width) * area;
  const { alpha = 1, flap = 0 } = o;
  const levels = Array.from({ length: 41 }, (_, i) => Math.exp(-4.4 * (i / 40) ** 1.7));
  const edge = (s: number): Pt[] => levels.map((k) => p.px([tent.at + s * half(roof, tent.width, Math.min(k, 0.9999)), k * top]));
  g.save();
  g.globalAlpha *= alpha;
  // 一片藍一片白，像馬戲團
  const seams = [-1, -0.7, -0.42, -0.14, 0.14, 0.42, 0.7, 1];
  for (let i = 0; i < seams.length - 1; i++) {
    const shape = [...edge(seams[i]), ...edge(seams[i + 1]).reverse()];
    g.fillStyle = i % 2 ? '#fbfcfe' : '#c9d8ee';
    g.globalAlpha = alpha * (i % 2 ? 0.72 : 0.62);
    g.beginPath();
    shape.forEach((q) => g.lineTo(...q));
    g.fill();
  }
  g.globalAlpha = alpha;
  for (const s of seams.slice(1, -1)) p.ink(edge(s), { pen: 'print', width: 1.3, seed: 3 });
  p.ink(edge(-1), { pen: 'ink', width: 3.2, seed: 11, taper: 0.7 });
  p.ink(edge(1), { pen: 'ink', width: 3.2, seed: 12, taper: 0.7 });
  g.restore();
  pennant(p, [tent.at, top], flap, alpha);
}

/** 帳篷頂的小旗，抓的就是它 */
export function pennant(p: Plot, at: Pt, flap: number, alpha: number, color = RED): void {
  const { g } = p;
  const [x, y] = p.px(at);
  g.save();
  g.globalAlpha *= alpha;
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(x, y + 2);
  g.lineTo(x, y - 30);
  g.stroke();
  g.beginPath();
  g.moveTo(x, y - 30);
  g.quadraticCurveTo(x + 12, y - 32 + Math.sin(flap) * 4, x + 26, y - 22 + Math.sin(flap + 1) * 4);
  g.quadraticCurveTo(x + 12, y - 18 + Math.sin(flap) * 3, x, y - 13);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 1.6;
  g.stroke();
  g.restore();
}

/** 只有外框的帳篷：原本的位置 */
export function drawGhost(p: Plot, roof: Roof, tent: Tent, area: number, width = 1.7): void {
  const top = peak(roof, tent.width) * area;
  const side = (s: number): Pt[] => Array.from({ length: 30 }, (_, i) => {
    const k = Math.exp(-4 * (i / 29) ** 1.7);
    return p.px([tent.at + s * half(roof, tent.width, Math.min(k, 0.9999)), k * top]);
  });
  p.ink([...side(-1).reverse(), ...side(1).slice(1)], { pen: 'pencil', dash: [7, 6], width, seed: 31 });
}

/** 沙地上的光腳丫。left 是左腳 */
export function drawFoot(p: Plot, x: number, y: number, o: { left?: boolean; size?: number; alpha?: number } = {}): void {
  const { g } = p;
  const [sx, sy] = p.px([x, y]);
  const s = o.size ?? 11;
  g.save();
  g.globalAlpha *= o.alpha ?? 1;
  g.translate(sx, sy);
  g.scale(o.left ? -s : s, s);
  g.rotate(0.16);
  g.fillStyle = INK;
  // 腳掌：前寬後窄，中間凹一點
  g.beginPath();
  g.moveTo(0.02, 1.02);
  g.bezierCurveTo(-0.42, 1.02, -0.4, 0.5, -0.3, 0.2);
  g.bezierCurveTo(-0.24, 0, -0.56, -0.2, -0.52, -0.52);
  g.bezierCurveTo(-0.46, -0.86, 0.44, -0.84, 0.5, -0.42);
  g.bezierCurveTo(0.54, -0.1, 0.36, 0.1, 0.36, 0.4);
  g.bezierCurveTo(0.36, 0.72, 0.4, 1.02, 0.02, 1.02);
  g.fill();
  for (const [tx, ty, r] of [[-0.46, -0.98, 0.2], [-0.13, -1.1, 0.145], [0.13, -1.08, 0.125], [0.35, -0.97, 0.11], [0.53, -0.8, 0.095]]) {
    g.beginPath();
    g.ellipse(tx, ty, r * 0.92, r * 1.12, 0, 0, 7);
    g.fill();
  }
  g.restore();
}

/** 嚇到的驚嘆號，size 0～1 */
export function drawShock(p: Plot, x: number, y: number, size: number, t: number): void {
  if (size < 0.04) return;
  const { g } = p;
  const [sx, sy] = p.px([x, y]);
  const s = 9 + 21 * size;
  g.save();
  g.translate(sx, sy);
  g.rotate(Math.sin(t * 19 + x * 3) * 0.12 * size);
  g.fillStyle = RED;
  for (const [dx, tilt, k] of size > 0.55 ? [[-0.24, -0.12, 0.86], [0.24, 0.12, 1]] : [[0, 0.06, 1]]) {
    g.save();
    g.translate(dx * s, 0);
    g.rotate(tilt);
    g.scale(s * k, s * k);
    g.beginPath();
    g.moveTo(-0.13, -1.25);
    g.quadraticCurveTo(0, -1.36, 0.13, -1.25);
    g.lineTo(0.05, -0.42);
    g.lineTo(-0.05, -0.42);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(0, -0.17, 0.105, 0, 7);
    g.fill();
    g.restore();
  }
  g.restore();
}

/** 泥土：從 top 一路鋪到紙的最下面。top 的邊緣歪歪的 */
export function drawSoil(p: Plot, top: number): void {
  const { g, box } = p;
  const [, floor] = p.px([0, top]);
  if (floor > p.h) return;
  const edge: Pt[] = [];
  for (let x = -10; x <= p.w + 10; x += 14) edge.push([x, floor + noise(x / 46, 8) * 7]);
  const shape: Pt[] = [...edge, [p.w + 10, p.h + 10], [-10, p.h + 10]];
  shade(g, shape, '#8b7763', { angle: -0.5, gap: 6, width: 5, alpha: 0.34, base: 0.2 });
  p.ink(edge, { pen: 'pencil', width: 2.2, seed: 61 });
  // 石頭和一條蟲，位置固定在土裡
  g.save();
  g.beginPath();
  shape.forEach((q) => g.lineTo(...q));
  g.clip();
  // 鏡頭會退後，洞也會挖深，所以同一塊土一直往旁邊、往下鋪
  const tiles = Array.from({ length: Math.max(Math.ceil((box.x[1] - box.x[0]) / TILE[0]) + 1, 1) }, (_, i) => Math.floor(box.x[0] / TILE[0]) + i);
  const layers = Array.from({ length: Math.max(Math.ceil(-box.y[0] / TILE[1]), 1) }, (_, i) => i);
  for (const tx of tiles) for (const ty of layers) for (const [x0, y0, r, k] of STONES) {
    const [x, y] = [x0 + tx * TILE[0], y0 - ty * TILE[1]];
    if (x > box.x[1] + 1 || x < box.x[0] - 1 || y - r > top + 0.2) continue;
    const pts: Pt[] = Array.from({ length: 10 }, (_, i) => {
      const t = (i / 9) * Math.PI * 2;
      const q = r * (1 + 0.18 * Math.sin(t * 2 + k) + 0.1 * Math.sin(t * 3 + k * 2));
      return p.px([x + Math.cos(t) * q * 1.3, y + Math.sin(t) * q * 0.8]);
    });
    g.fillStyle = PAPER;
    g.beginPath();
    pts.forEach((q) => g.lineTo(...q));
    g.fill();
    p.ink(pts, { pen: 'pencil', width: 1.7, seed: Math.round(k * 10) });
  }
  const worm: Pt[] = Array.from({ length: 16 }, (_, i) => p.px([2.6 + i * 0.075, -1.35 + Math.sin(i * 0.85) * 0.11]));
  p.ink(worm, { pen: 'red', width: Math.max(p.ux * 0.09, 3), seed: 4, alpha: 0.55, taper: 0.5 });
  g.restore();
}
const TILE = [12.9, 3] as const;
const STONES = [[0.9, -1.25, 0.17, 1], [4.6, -1.5, 0.13, 2.2], [6.3, -1.15, 0.21, 0.4], [8.9, -1.42, 0.15, 3.1], [12.5, -1.3, 0.16, 5], [1.8, -2.3, 0.22, 1.7], [5.5, -2.6, 0.16, 4], [7.7, -2.2, 0.12, 2.9], [10.4, -2.5, 0.2, 0.9], [3.4, -3.3, 0.18, 3.6], [9.4, -3.5, 0.14, 2], [12.2, -3.2, 0.22, 1.2], [0.6, -3.6, 0.15, 5.5]] as const;

/** 插在土裡的鏟子，(x, y) 是握把 */
export function drawShovel(p: Plot, x: number, y: number, s = 1): void {
  const { g } = p;
  const [sx, sy] = p.px([x, y]);
  g.save();
  g.translate(sx, sy);
  g.scale(s, s);
  g.rotate(0.06);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = INK;
  // 鏟面
  g.beginPath();
  g.moveTo(-17, 74);
  g.lineTo(17, 74);
  g.lineTo(16, 104);
  g.quadraticCurveTo(12, 124, 0, 132);
  g.quadraticCurveTo(-12, 124, -16, 104);
  g.closePath();
  g.fillStyle = '#dfe6f1';
  g.fill();
  g.lineWidth = 2.6;
  g.stroke();
  g.beginPath();
  g.moveTo(0, 82);
  g.lineTo(0, 112);
  g.lineWidth = 1.6;
  g.stroke();
  // 木柄
  g.beginPath();
  g.rect(-4.5, 6, 9, 70);
  g.fillStyle = '#e9cfa2';
  g.fill();
  g.lineWidth = 2.2;
  g.stroke();
  // 握把
  g.beginPath();
  g.moveTo(-15, -9);
  g.lineTo(15, -9);
  g.lineTo(6, 8);
  g.lineTo(-6, 8);
  g.closePath();
  g.fillStyle = YELLOW;
  g.fill();
  g.stroke();
  g.restore();
}

/** 營釘 */
export function drawPeg(p: Plot, x: number, side: number, k: number): void {
  const { g } = p;
  const [sx, sy] = p.px([x, 0]);
  g.save();
  g.translate(sx, sy - (1 - k) * 46);
  g.rotate(side * 0.35);
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.lineWidth = 4;
  g.globalAlpha *= Math.min(k * 2, 1);
  g.beginPath();
  g.moveTo(0, -13);
  g.lineTo(0, 12);
  g.moveTo(-5, -13);
  g.lineTo(5, -13);
  g.stroke();
  g.restore();
}
