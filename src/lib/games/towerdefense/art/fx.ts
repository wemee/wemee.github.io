/** 特效的畫法：電弧、風、路線的縫線、放東西時的範圍、紙條與大字。 */
import { FAN_HALF_ANGLE, ITEMS } from '../config';
import type { ItemKind, Point } from '../types';
import { flame, star } from './items';
import { CREAM, INK, NAVY, RED, TAU, label, noise, oval, rounded, type Ctx } from './pen';

/** 鋸齒狀的電。age 0～1；seed 讓每一步的形狀不一樣，看起來才會跳 */
export function drawBolt(g: Ctx, from: Point, to: Point, age: number, seed: number) {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const n = Math.max(2, Math.round(len / 9));
  const nx = -(to.y - from.y) / (len || 1);
  const ny = (to.x - from.x) / (len || 1);
  const path = (wild: number, s: number) => {
    g.beginPath();
    g.moveTo(from.x, from.y);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const off = (noise(s + i * 3.7) - 0.5) * wild * Math.sin(t * Math.PI);
      g.lineTo(from.x + (to.x - from.x) * t + nx * off, from.y + (to.y - from.y) * t + ny * off);
    }
    g.lineTo(to.x, to.y);
  };
  const fade = 1 - age;
  g.save();
  g.lineCap = g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighter';
  path(22, seed);
  g.strokeStyle = `rgba(90,110,255,${0.5 * fade})`;
  g.lineWidth = 11 * fade + 2;
  g.stroke();
  g.strokeStyle = `rgba(130,210,255,${0.8 * fade})`;
  g.lineWidth = 5 * fade + 1;
  g.stroke();
  path(30, seed + 9);
  g.lineWidth = 1.6;
  g.strokeStyle = `rgba(190,230,255,${0.8 * fade})`;
  g.stroke();
  g.globalCompositeOperation = 'source-over';
  path(22, seed);
  g.strokeStyle = `rgba(255,255,255,${fade})`;
  g.lineWidth = 2.4 * fade + 0.6;
  g.stroke();
  g.restore();
}

/** 漫畫的「啪」 */
export function drawPop(g: Ctx, x: number, y: number, age: number, size = 1, color = '#fff') {
  const k = Math.sin(Math.min(age * 1.5, 1) * Math.PI * 0.5);
  g.save();
  g.globalAlpha = 1 - age ** 2;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineWidth = 3 * (1 - age) * size;
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + x;
    const [r0, r1] = [(6 + k * 12) * size, (9 + k * 20) * size];
    g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
  }
  g.stroke();
  if (age < 0.35) {
    g.fillStyle = color;
    star(g, x, y, 17 * size * (1 - age), 6, 0.45, x);
  }
  g.restore();
}

/** 一陣風。fire 就是把火吹出去 */
export function drawGust(g: Ctx, x: number, y: number, angle: number, range: number, age: number, fire: boolean) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const u = age * 1.5 - noise(i) * 0.5;
    if (u <= 0 || u >= 1) continue;
    const a = (i / 8 - 0.5) * FAN_HALF_ANGLE * 1.7;
    const d = 24 + u * (range - 24);
    const len = 46 * Math.sin(u * Math.PI);
    if (fire) {
      for (let k = 0; k < 3; k++) {
        const r = d - k * 14;
        if (r > 20) flame(g, Math.cos(a) * r, Math.sin(a) * r, (9 - k * 2) * Math.sin(u * Math.PI) + 1, age * 30 + i, 0.9);
      }
      continue;
    }
    g.strokeStyle = `rgba(255,255,255,${0.85 * Math.sin(u * Math.PI)})`;
    g.lineWidth = 3.2;
    g.beginPath();
    const wave = (r: number) => Math.sin(r * 0.05 + i) * 5;
    g.moveTo(Math.cos(a) * (d - len), Math.sin(a) * (d - len) + wave(d - len));
    g.quadraticCurveTo(Math.cos(a) * (d - len / 2), Math.sin(a) * (d - len / 2) + wave(d - len / 2) * 1.6, Math.cos(a) * d, Math.sin(a) * d + wave(d));
    g.stroke();
  }
  g.restore();
}

/** 螞蟻的路線：一條會往前跑的縫線 */
export function drawTrail(g: Ctx, points: Point[], t: number, alpha: number, loud = false) {
  if (points.length < 2) return;
  const path = () => {
    g.beginPath();
    g.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      g.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    const end = points[points.length - 1];
    g.lineTo(end.x, end.y);
  };
  g.save();
  g.globalAlpha = alpha;
  g.lineCap = 'round';
  g.setLineDash([10, 9]);
  g.lineDashOffset = -t * 17;
  g.translate(0.8, 2);
  path();
  g.strokeStyle = 'rgba(60,10,40,.35)';
  g.lineWidth = 4;
  g.stroke();
  g.translate(-0.8, -2);
  path();
  g.strokeStyle = loud ? '#ffd23c' : NAVY;
  g.lineWidth = loud ? 4.4 : 3.6;
  g.stroke();
  path();
  g.strokeStyle = loud ? '#fff6cf' : 'rgba(150,172,245,.7)';
  g.lineWidth = 1.1;
  g.stroke();
  g.restore();
}

/** 這樣東西管得到哪裡 */
export function drawReach(g: Ctx, kind: ItemKind, x: number, y: number, level: number, angle: number, ok: boolean, t: number) {
  const range = ITEMS[kind].tiers[level].range;
  g.save();
  g.beginPath();
  if (kind === 'fan') {
    g.moveTo(x, y);
    g.arc(x, y, range, angle - FAN_HALF_ANGLE, angle + FAN_HALF_ANGLE);
    g.closePath();
  } else g.arc(x, y, range, 0, TAU);
  g.fillStyle = ok ? 'rgba(255,248,214,.2)' : 'rgba(214,40,40,.3)';
  g.fill();
  g.setLineDash([9, 7]);
  g.lineDashOffset = -t * 14;
  g.lineCap = 'round';
  g.strokeStyle = ok ? '#fffdf0' : '#ff5a4a';
  g.lineWidth = 3;
  g.stroke();
  g.restore();
}

/** 一張紙膠帶，寫著下一波從這裡來多少 */
export function drawTag(g: Ctx, x: number, y: number, w: number, h: number, tilt: number, content: (g: Ctx) => void) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.fillStyle = 'rgba(46,14,44,.3)';
  rounded(g, -w / 2 + 3, -h / 2 + 4, w, h, 2);
  g.fill();
  g.beginPath();
  g.moveTo(-w / 2, -h / 2);
  g.lineTo(w / 2, -h / 2);
  // 撕開的邊
  for (let i = 1; i <= 5; i++) g.lineTo(w / 2 + (i % 2 ? 3 : -1), -h / 2 + (h * i) / 5);
  g.lineTo(-w / 2, h / 2);
  for (let i = 1; i < 5; i++) g.lineTo(-w / 2 + (i % 2 ? -3 : 1), h / 2 - (h * i) / 5);
  g.closePath();
  g.fillStyle = '#fffaf0';
  g.fill();
  content(g);
  g.restore();
}

/** 連鎖幾隻。n 越大字越大越紅 */
export function drawChain(g: Ctx, n: number, x: number, y: number, pop: number, alpha: number, t: number) {
  const size = 40 + Math.min(n, 30) * 1.7;
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  g.rotate(-0.1 + Math.sin(t * 31) * 0.02 * pop);
  const k = 1 + pop * 0.45;
  g.scale(k, k);
  label(g, '連鎖', -size * 0.12, -size * 0.02, size * 0.42, { align: 'right', fill: INK });
  label(g, String(n), 0, -size * 0.06, size, { align: 'left', fill: n >= 12 ? RED : n >= 7 ? '#c8500f' : INK });
  g.restore();
}

/** 章歪歪地蓋上去之後佔多大 */
export function stampSize(name: string, fresh: boolean): [w: number, h: number] {
  const size = fresh ? 34 : 24;
  const w = name.length * size * 1.04 + size * 0.75;
  return [w, size * 1.5 + w * 0.12];
}
/** 湊到一道菜：蓋一個章 */
export function drawStamp(g: Ctx, name: string, x: number, y: number, age: number, fresh: boolean) {
  const drop = Math.min(age / 0.16, 1);
  const k = 2.1 - 1.1 * drop;
  const out = Math.min((1 - age) / 0.2, 1);
  g.save();
  g.globalAlpha = Math.min(drop, out);
  g.translate(x, y);
  g.rotate(-0.12);
  g.scale(k, k);
  const size = fresh ? 34 : 24;
  const [w] = stampSize(name, fresh);
  g.fillStyle = 'rgba(46,14,44,.3)';
  rounded(g, -w / 2 + 3, -size * 0.75 + 4, w, size * 1.5, 7);
  g.fill();
  g.fillStyle = RED;
  rounded(g, -w / 2, -size * 0.75, w, size * 1.5, 7);
  g.fill();
  g.strokeStyle = CREAM;
  g.lineWidth = 1.8;
  rounded(g, -w / 2 + 4, -size * 0.75 + 4, w - 8, size * 1.5 - 8, 4);
  g.stroke();
  label(g, name, 0, 1, size, { fill: CREAM, width: 0, bold: size * 0.03 });
  g.restore();
}

/** 空盤子上的牙籤旗 */
export function drawThanks(g: Ctx, x: number, y: number, t: number) {
  const rise = Math.min(t / 0.5, 1);
  const k = rise < 1 ? 1 - (1 - rise) ** 3 : 1 + Math.sin(Math.min((t - 0.5) * 9, 9)) * 0.05 * Math.max(1 - (t - 0.5), 0);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = 'rgba(46,18,52,.28)';
  g.save();
  g.rotate(0.5);
  g.fillRect(0, -2, 92, 4);
  g.restore();
  const wood = g.createLinearGradient(-2, 0, 3, 0);
  wood.addColorStop(0, '#e8b877');
  wood.addColorStop(1, '#a66a33');
  g.fillStyle = wood;
  g.beginPath();
  g.moveTo(-2.4, -108);
  g.lineTo(2.4, -108);
  g.lineTo(0.6, 4);
  g.lineTo(-0.6, 4);
  g.closePath();
  g.fill();
  const wave = (u: number) => Math.sin(t * 2.4 - u * 4) * 3 * u;
  g.beginPath();
  g.moveTo(1, -108);
  for (let i = 0; i <= 10; i++) g.lineTo(1 + i * 11.6, -108 + wave(i / 10));
  g.lineTo(104, -86 + wave(1));
  for (let i = 10; i >= 0; i--) g.lineTo(1 + i * 11.6, -64 + wave(i / 10));
  g.closePath();
  g.fillStyle = '#fffaf0';
  g.fill();
  g.strokeStyle = 'rgba(80,30,40,.5)';
  g.lineWidth = 1.4;
  g.stroke();
  label(g, '謝謝招待', 51, -85.5 + wave(0.45), 23, { width: 0, fill: INK, bold: 0.8 });
  g.restore();
}

export function drawCoin(g: Ctx, x: number, y: number, r: number) {
  oval(g, x, y + r * 0.16, r, r);
  g.fillStyle = '#8f5a1c';
  g.fill();
  oval(g, x, y, r, r);
  g.fillStyle = '#e0a13c';
  g.fill();
  oval(g, x, y, r * 0.76, r * 0.76);
  g.strokeStyle = 'rgba(120,66,14,.6)';
  g.lineWidth = r * 0.12;
  g.stroke();
}
