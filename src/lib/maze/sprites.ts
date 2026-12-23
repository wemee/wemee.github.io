/** 疊在土上面的小東西：蟋蟀、路線、水花、土粒。都畫在 2D canvas 上。 */

import { dx, dy, type Dir } from './maze';
import type { SoilInfo } from './soils';

type Ctx = CanvasRenderingContext2D;
type Lines = Pick<SoilInfo, 'chalk' | 'shade'>;
type Colors = Pick<SoilInfo, 'ink' | 'paper'>;
interface Spot { x: number; y: number; cell: number }

/**
 * 從上面看下去的蟋蟀，頭朝右，size 大約是身長，walk 是腳的步伐。
 * 要像蟋蟀不像蟑螂，靠的是大圓頭、兩隻折起來的粗後腿，和往前捲的短觸角。
 */
export function drawCricket(g: Ctx, x: number, y: number, size: number, angle: number, walk: number, { ink, paper }: Colors, { outline = false, belly = false } = {}) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size);
  g.lineCap = g.lineJoin = 'round';
  if (size > 11) {
    if (outline) cricketShape(g, walk, paper, 0.13);
    cricketShape(g, walk, ink, 0);
    g.fillStyle = g.strokeStyle = paper;
    g.lineWidth = 0.045;
    g.beginPath();
    if (belly) for (const px of [-0.34, -0.2, -0.06]) (g.moveTo(px, -0.09), g.lineTo(px, 0.09));
    else {
      // 翅膀的脈，交疊成一個 V
      g.moveTo(0.1, -0.02);
      g.lineTo(-0.38, -0.07);
      g.moveTo(0.1, 0.05);
      g.lineTo(-0.36, 0.07);
    }
    g.stroke();
    for (const k of [-1, 1]) {
      g.fillStyle = paper;
      g.beginPath();
      g.arc(0.42, k * 0.125, 0.075, 0, 7);
      g.fill();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(0.445, k * 0.12, belly ? 0.02 : 0.04, 0, 7);
      g.fill();
    }
  } else {
    g.fillStyle = ink;
    g.beginPath();
    g.ellipse(0, 0, 0.5, 0.26, 0, 0, 7);
    g.fill();
  }
  g.restore();
}

/** 蟋蟀的剪影；grow 是往外長多少，拿來描邊 */
function cricketShape(g: Ctx, walk: number, color: string, grow: number) {
  g.fillStyle = g.strokeStyle = color;
  const swing = (phase: number) => Math.sin(walk + phase) * 0.07;
  g.lineWidth = 0.045 + grow;
  g.beginPath();
  for (const k of [-1, 1]) {
    g.moveTo(0.46, k * 0.06);
    g.bezierCurveTo(0.66, k * 0.1, 0.8, k * (0.2 + swing(1) * 0.4), 0.72, k * (0.38 + swing(0) * 0.4));
  }
  g.stroke();
  g.lineWidth = 0.07 + grow;
  g.beginPath();
  for (const k of [-1, 1]) {
    const flip = k > 0 ? Math.PI : 0;
    g.moveTo(0.22, k * 0.12);
    g.lineTo(0.32 + swing(flip), k * 0.34);
    g.moveTo(0.08, k * 0.14);
    g.lineTo(0.06 + swing(flip + 2), k * 0.37);
  }
  g.stroke();
  for (const k of [-1, 1]) {
    // 後腿：粗的大腿往前頂出膝蓋，細的小腿往後蹬
    const kick = swing(k > 0 ? 0 : Math.PI);
    const kneeX = 0.02 + kick, kneeY = k * 0.42;
    g.lineWidth = 0.17 + grow;
    g.beginPath();
    g.moveTo(-0.2, k * 0.14);
    g.lineTo(kneeX - 0.06, kneeY * 0.86);
    g.stroke();
    g.lineWidth = 0.065 + grow;
    g.beginPath();
    g.moveTo(kneeX, kneeY);
    g.lineTo(-0.46 + kick * 1.6, k * 0.36);
    g.lineTo(-0.56 + kick * 1.6, k * 0.42);
    g.stroke();
  }
  g.lineWidth = grow || 0.001;
  for (const [px, rx, ry] of [[-0.16, 0.35, 0.17], [0.14, 0.15, 0.2], [0.35, 0.18, 0.2]] as const) {
    g.beginPath();
    g.ellipse(px, 0, rx, ry, 0, 0, 7);
    g.fill();
    g.stroke();
  }
}

/** 沿著格子中心的一條線 */
export function drawPath(g: Ctx, cells: ArrayLike<number>, w: number, x: number, y: number, cell: number, { chalk, shade }: Lines) {
  if (cells.length < 2) return;
  g.beginPath();
  for (let i = 0; i < cells.length; i++) g.lineTo(x + ((cells[i] % w) + 0.5) * cell, y + (((cells[i] / w) | 0) + 0.5) * cell);
  g.lineJoin = g.lineCap = 'round';
  const thick = Math.max(cell * 0.2, 1.6);
  for (const [color, k] of [[shade, 2.1], [chalk, 1]] as const) {
    g.strokeStyle = color;
    g.lineWidth = thick * k;
    g.stroke();
  }
}

/** 出口：洞口的光，一圈一圈亮 */
export function drawExit(g: Ctx, { x, y, cell }: Spot, now: number, { chalk, shade }: Lines) {
  const r = Math.max(cell * 0.3, 4);
  g.strokeStyle = g.fillStyle = chalk;
  for (const lag of [0, 0.5]) {
    const t = (now * 0.8 + lag) % 1;
    g.globalAlpha = (1 - t) * 0.9;
    g.lineWidth = r * 0.3;
    g.beginPath();
    g.arc(x, y, r * (1 + t * 1.6), 0, 7);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.strokeStyle = shade;
  g.lineWidth = r * 0.34;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x - r * 0.4, y);
  g.lineTo(x + r * 0.42, y);
  g.moveTo(x + r * 0.05, y - r * 0.4);
  g.lineTo(x + r * 0.45, y);
  g.lineTo(x + r * 0.05, y + r * 0.4);
  g.stroke();
}

/** 岔路口往 d 的箭頭，畫在蟋蟀身體外面。還沒選的往前一頂一頂，選好的站定 */
export function drawTurn(g: Ctx, { x, y, cell }: Spot, d: Dir, now: number, { chalk, shade }: Lines, sure: boolean) {
  const r = Math.max(cell * 0.24, 4.5);
  const push = Math.max(cell * 1.2, 20) + (sure ? 0 : Math.sin(now * 9) * r * 0.25);
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(dy(d), dx(d)));
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(push - r * 0.5, -r);
  g.lineTo(push + r * 0.5, 0);
  g.lineTo(push - r * 0.5, r);
  for (const [color, w] of [[shade, 1.15], [chalk, 0.6]] as const) {
    g.strokeStyle = color;
    g.lineWidth = r * w;
    g.stroke();
  }
  g.restore();
}

/** 指著的那一格旁邊的牌子，不會跑出迷宮外 */
export function drawTag(g: Ctx, { x, y, cell }: Spot, text: string, { chalk, shade }: Lines, box: { x: number; y: number; size: number }) {
  g.font = "900 17px 'Noto Sans TC', 'PingFang TC', sans-serif";
  const w = g.measureText(text).width + 20;
  const h = 32;
  const left = Math.min(Math.max(x - w / 2, box.x), box.x + box.size - w);
  const above = y - cell * 0.6 - h - 8;
  const top = above < box.y ? y + cell * 0.6 + 8 : above;
  g.fillStyle = shade;
  g.beginPath();
  g.roundRect(left, top, w, h, 8);
  g.fill();
  g.fillStyle = chalk;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, left + w / 2, top + h / 2 + 1);
}
