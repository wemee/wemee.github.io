/** 三台的招牌。不會動的部分進快取，燈與燈籠每一格畫 */
import type { MachineId } from '../session';
import type { Box } from './scene';
import { text } from './screen';
import { FILM, FONT, INK, THEMES } from './theme';

type G = CanvasRenderingContext2D;

/** 大字往右下長出厚度 */
function extrude(g: G, s: string, x: number, y: number, size: number, depth: number, side: string, fill: string | CanvasGradient, edge: string, scaleX = 1) {
  g.save();
  g.translate(x, y);
  g.scale(scaleX, 1);
  for (let i = depth; i > 0; i--) text(g, s, i * 0.55, i, size, { font: FONT, fill: side, stroke: side, width: size * 0.14 });
  text(g, s, 0, 0, size, { font: FONT, fill: fill as string, stroke: edge, width: size * 0.12 });
  g.restore();
}

export function drawSign(g: G, id: MachineId, b: Box) {
  const { title } = THEMES[id];
  g.save();
  g.translate(b.x, b.y);
  g.lineJoin = 'round';
  // 手機上只剩一塊小的，字是主角
  if (b.h < 60) {
    const size = Math.min(b.h * 0.82, b.w / 3.1);
    if (id === 'digipachi') extrude(g, title, b.w / 2, b.h / 2 + 2, size, 4, '#5a0a0a', '#ffd23a', '#7d0f12');
    if (id === 'hanemono') extrude(g, title, b.w / 2, b.h / 2 + 2, size, 4, '#07333d', '#fff6d8', '#07434f');
    if (id === 'mix') extrude(g, title, b.w / 2, b.h / 2 + 2, size, 4, '#ff2d86', '#e8ff3a', '#0a070d');
    g.restore();
    return;
  }
  if (id === 'digipachi') plaque(g, title, b);
  else if (id === 'hanemono') jet(g, title, b);
  else neon(g, title, b);
  g.restore();
}

/** 廟口的匾額 */
function plaque(g: G, title: string, { w, h }: Box) {
  const pad = h * 0.11;
  g.shadowColor = 'rgba(50,0,0,.55)';
  g.shadowBlur = 18;
  g.shadowOffsetY = 8;
  const frame = g.createLinearGradient(0, 0, 0, h);
  ['#ffe9a8', '#e09a24', '#8a4d0c', '#ffd977', '#a8620f'].forEach((c, i) => frame.addColorStop(i / 4, c));
  g.beginPath();
  g.moveTo(pad * 1.4, 0);
  g.lineTo(w - pad * 1.4, 0);
  g.lineTo(w, pad * 1.4);
  g.lineTo(w, h - pad * 1.4);
  g.lineTo(w - pad * 1.4, h);
  g.lineTo(pad * 1.4, h);
  g.lineTo(0, h - pad * 1.4);
  g.lineTo(0, pad * 1.4);
  g.closePath();
  g.fillStyle = frame;
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 3;
  g.strokeStyle = '#4c0c0c';
  g.stroke();
  g.fillStyle = '#0c5f4b';
  g.fillRect(pad * 1.5, pad * 1.5, w - pad * 3, h - pad * 3);
  g.strokeRect(pad * 1.5, pad * 1.5, w - pad * 3, h - pad * 3);
  // 板子上的回紋
  g.save();
  g.beginPath();
  g.rect(pad * 1.5, pad * 1.5, w - pad * 3, h - pad * 3);
  g.clip();
  g.strokeStyle = 'rgba(255,214,120,.2)';
  g.lineWidth = 2;
  const u = h * 0.16;
  g.beginPath();
  for (let x = 0; x < w; x += u * 2) {
    for (let y = 0; y < h; y += u * 2) {
      g.moveTo(x, y + u * 1.4);
      g.lineTo(x, y);
      g.lineTo(x + u * 1.4, y);
      g.lineTo(x + u * 1.4, y + u);
      g.lineTo(x + u * 0.6, y + u);
      g.lineTo(x + u * 0.6, y + u * 0.6);
    }
  }
  g.stroke();
  g.restore();
  const size = Math.min(h * 0.74, w * 0.27);
  const gold = g.createLinearGradient(0, -size / 2, 0, size / 2);
  ['#fff9da', '#ffd23a', '#f79a12', '#ffe27a'].forEach((c, i) => gold.addColorStop([0, 0.45, 0.62, 1][i], c));
  [...title].forEach((c, i) => extrude(g, c, w / 2 + (i - 1) * size * 1.12, h / 2 - size * 0.02, size, size * 0.085, '#5a0a0a', gold, '#7d0f12'));
}

/** 七〇年代機場餐廳的那種字 */
function jet(g: G, title: string, { w, h }: Box) {
  const r = h * 0.47;
  const step = Math.min(r * 2.02, w / 3.05);
  const colors = ['#e4572e', '#f4e6c3', '#1b4f9c'];
  const inks = ['#fff6d8', '#0f3a6b', '#ffd23a'];
  const x0 = w / 2 - step;
  // 後面三條飛過去的線
  ['#e4572e', '#ffb12e', '#fff6d8'].forEach((c, i) => {
    g.beginPath();
    g.moveTo(-60, h * 0.36 + i * h * 0.13);
    g.lineTo(w + 400, h * 0.36 + i * h * 0.13);
    g.lineWidth = h * 0.085;
    g.strokeStyle = c;
    g.stroke();
  });
  [...title].forEach((c, i) => {
    const x = x0 + i * step;
    g.beginPath();
    g.arc(x + 4, h / 2 + 6, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(4,40,50,.45)';
    g.fill();
    g.beginPath();
    g.arc(x, h / 2, r, 0, Math.PI * 2);
    g.fillStyle = colors[i];
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = '#07333d';
    g.stroke();
    text(g, c, x, h / 2 + 2, r * 1.24, { font: FONT, fill: inks[i], width: 0 });
  });
}

function neon(g: G, title: string, { w, h }: Box) {
  const size = Math.min(h * 0.86, w * 0.31);
  g.translate(w / 2, h / 2);
  g.transform(1, 0, -0.14, 1, 0, 0);
  // 錯版的兩色影子
  text(g, title, -5, 5, size, { font: FONT, fill: '#2ae6c8', stroke: '#2ae6c8', width: size * 0.09 });
  text(g, title, 6, -3, size, { font: FONT, fill: '#ff2d86', stroke: '#ff2d86', width: size * 0.09 });
  text(g, title, 0, 0, size, { font: FONT, fill: '#e8ff3a', stroke: '#0a070d', width: size * 0.13 });
}

/** 會動的：燈籠搖、霓虹閃 */
export function drawSignLive(g: G, id: MachineId, b: Box, t: number, mood: number, still: boolean, halo: HTMLCanvasElement) {
  if (b.h < 60) return;
  const th = THEMES[id];
  if (id === 'digipachi') {
    const n = 15;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < n; i++) {
        const on = still ? 0.7 : mood > 1 ? (Math.floor(t * 6) + i + row) % 2 : 0.5 + 0.5 * Math.sin(t * (mood ? 8 : 2.4) - i * 0.8 + row * 2);
        const x = b.x + b.h * 0.2 + ((b.w - b.h * 0.4) * i) / (n - 1);
        const y = b.y + (row ? b.h * 0.92 : b.h * 0.08);
        bulb(g, x, y, 3.6, on, th.bulb, halo);
      }
    }
  } else if (id === 'mix') {
    const flick = still ? 1 : 0.65 + 0.35 * Math.sin(t * 9) * Math.sin(t * 2.3);
    g.save();
    g.globalAlpha = 0.5 * flick;
    g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(b.x + b.w / 2, b.y + b.h / 2, 10, b.x + b.w / 2, b.y + b.h / 2, b.w * 0.6);
    glow.addColorStop(0, 'rgba(255,45,134,.4)');
    glow.addColorStop(1, 'rgba(255,45,134,0)');
    g.fillStyle = glow;
    g.fillRect(b.x - 80, b.y - 60, b.w + 160, b.h + 120);
    g.restore();
  }
}

/** 燈暈先畫成貼圖，七十顆燈每一格各做一個漸層太花時間 */
export function haloSprite(make: (w: number, h: number) => HTMLCanvasElement, color: string): HTMLCanvasElement {
  const c = make(48, 48);
  const g = c.getContext('2d')!;
  const glow = g.createRadialGradient(24, 24, 3, 24, 24, 24);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'rgba(255,200,80,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 48, 48);
  return c;
}

export function bulb(g: G, x: number, y: number, r: number, on: number, color: string, halo: HTMLCanvasElement) {
  g.beginPath();
  g.arc(x, y, r + 1.4, 0, Math.PI * 2);
  g.fillStyle = INK;
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.globalAlpha = 0.42 + 0.58 * on;
  g.fillStyle = color;
  g.fill();
  if (on > 0.5) {
    g.globalAlpha = (on - 0.5) * 0.9;
    g.drawImage(halo, x - r * 3.6, y - r * 3.6, r * 7.2, r * 7.2);
  }
  g.globalAlpha = 1;
}

/** X 光片上的招牌只剩骨架 */
export function drawSignFilm(g: G, id: MachineId, b: Box) {
  const { title } = THEMES[id];
  const size = Math.min(b.h * 0.74, b.w * 0.27);
  g.save();
  g.globalAlpha = 0.28;
  text(g, title, b.x + b.w / 2, b.y + b.h / 2, size, { font: FONT, fill: 'rgba(0,0,0,0)', stroke: FILM.line, width: 1.6 });
  g.restore();
}
