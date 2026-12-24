/**
 * 草莓蛋糕。有高度的俯視：每一塊都是往上長的柱子，從後面往前畫，
 * 被搬走的地方自然露出海綿、鮮奶油和草莓夾層。
 */
import { clamp } from '@/lib/kit/juice';
import type { Disc, Piece } from '../types';
import { TAU, cast, noise, oval, type Ctx } from './pen';

export const CAKE_H = 30;

/** 古早味花盤：白瓷、藍邊、一圈筆觸花 */
export function drawPlate(g: Ctx, { x, y }: Disc, r: number) {
  cast(g, x + 3, y + 5, r * 1.01, 9, 0.3);
  oval(g, x, y + 4, r, r * 0.97);
  g.fillStyle = '#9fa9bd';
  g.fill();
  oval(g, x, y, r, r * 0.97);
  g.fillStyle = '#f8f8f4';
  g.fill();
  g.lineWidth = 3.4;
  g.strokeStyle = '#2f59a8';
  oval(g, x, y, r - 3.4, r * 0.97 - 3.4);
  g.stroke();
  g.lineWidth = 1;
  oval(g, x, y, r - 8, r * 0.97 - 8);
  g.stroke();
  const rr = r - 16;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr * 0.97;
    g.save();
    g.translate(px, py);
    g.rotate(a);
    if (i % 3 === 0) {
      g.fillStyle = '#d8466a';
      for (let k = 0; k < 5; k++) {
        const b = (k / 5) * TAU;
        oval(g, Math.cos(b) * 3.2, Math.sin(b) * 3.2, 2.7);
        g.fill();
      }
      g.fillStyle = '#f7cf52';
      oval(g, 0, 0, 1.8);
      g.fill();
    } else {
      g.fillStyle = '#4c8f5c';
      oval(g, 0, i % 3 === 1 ? 2 : -2, 1.9, 5, i % 3 === 1 ? -0.5 : 0.5);
      g.fill();
    }
    g.restore();
  }
  // 盤底的凹槽
  oval(g, x, y, r - 24, (r - 24) * 0.97);
  g.strokeStyle = 'rgba(60,80,130,.2)';
  g.lineWidth = 1.6;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.75)';
  g.beginPath();
  g.ellipse(x - r * 0.62, y - r * 0.62, 15, 3.4, -0.8, 0, TAU);
  g.fill();
}

const SPONGE = '#f0c56d';
const SPONGE_DARK = '#d99d45';
const CREAM_TOP = '#fffaf0';

interface Corner {
  x: number;
  y: number;
  /** 這條邊隔壁還有一塊，看不到就不用畫 */
  hidden: boolean;
  /** 這條邊是哪一種面：外圍的鮮奶油，還是切開的斷面 */
  crust: boolean;
}

const RING = [16, 10, 4];
const FIRST = [0, 16, 26];

function corners(p: Piece, c: Disc, here?: Set<number>): Corner[] {
  const out: Corner[] = [];
  const n = 6;
  const beside = (d: number) =>
    !!here?.has(FIRST[p.ring] + ((p.id - FIRST[p.ring] + d + RING[p.ring]) % RING[p.ring]));
  for (let i = 0; i <= n; i++) {
    const a = p.a0 + ((p.a1 - p.a0) * i) / n;
    out.push({ x: c.x + Math.cos(a) * p.r1, y: c.y + Math.sin(a) * p.r1, crust: i < n && p.ring === 0, hidden: i === n && beside(1) });
  }
  if (p.r0 > 0) {
    for (let i = n; i >= 0; i--) {
      const a = p.a0 + ((p.a1 - p.a0) * i) / n;
      out.push({ x: c.x + Math.cos(a) * p.r0, y: c.y + Math.sin(a) * p.r0, crust: false, hidden: i === 0 && beside(-1) });
    }
  } else out.push({ x: c.x, y: c.y, crust: false, hidden: beside(-1) });
  return out;
}

const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;

function wall(g: Ctx, a: Corner, b: Corner, seed: number) {
  // 左右各多一點點，相鄰兩面之間才不會露出一條縫
  const over = a.crust ? 0.45 : 0;
  const quad = (from: number, to: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(a.x + over, a.y - from);
    g.lineTo(b.x - over, b.y - from);
    g.lineTo(b.x - over, b.y - to);
    g.lineTo(a.x + over, a.y - to);
    g.closePath();
    g.fill();
  };
  // 面對光的亮、背光的暗
  const nx = b.y - a.y;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const shade = 0.5 + (nx / len) * 0.5;
  if (a.crust) {
    quad(-0.6, CAKE_H, '#fbeedd');
    quad(-0.6, CAKE_H, mix([251, 238, 221], [226, 188, 196], shade));
    return;
  }
  quad(-0.6, CAKE_H, SPONGE);
  quad(-0.6, 3, SPONGE_DARK);
  quad(11, 18, '#fff6e8');
  quad(CAKE_H - 5, CAKE_H, '#fffaf0');
  // 夾層裡的草莓
  const n = Math.max(1, Math.round(len / 7));
  for (let i = 0; i < n; i++) {
    const t = clamp((i + 0.3 + noise(seed + i) * 0.4) / n, 4 / len, 1 - 4 / len);
    g.fillStyle = noise(seed + i * 3) > 0.5 ? '#e23b3f' : '#f1696a';
    oval(g, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 14.4, Math.min((len / n) * 0.42, 3.6), 2.6);
    g.fill();
  }
  quad(-0.6, CAKE_H, `rgba(110,40,60,${0.04 + shade * 0.17})`);
}

export function strawberry(g: Ctx, x: number, y: number, r: number, angle = 0.5, leaf = false) {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(120,30,50,.28)';
  oval(g, r * 0.35, r * 0.32, r * 0.95, r * 0.8);
  g.fill();
  g.rotate(angle);
  g.beginPath();
  g.moveTo(-r * 0.85, -r * 0.35);
  g.bezierCurveTo(-r * 0.7, -r * 1.02, r * 0.7, -r * 1.02, r * 0.85, -r * 0.35);
  g.bezierCurveTo(r * 0.95, r * 0.35, r * 0.35, r * 1.12, 0, r * 1.18);
  g.bezierCurveTo(-r * 0.35, r * 1.12, -r * 0.95, r * 0.35, -r * 0.85, -r * 0.35);
  g.closePath();
  const skin = g.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.25);
  skin.addColorStop(0, '#ff6a5c');
  skin.addColorStop(0.45, '#e5272e');
  skin.addColorStop(1, '#a9132a');
  g.fillStyle = skin;
  g.fill();
  g.fillStyle = '#ffd98a';
  for (const [sx, sy] of [[-0.42, -0.2], [0.02, -0.38], [0.45, -0.16], [-0.2, 0.2], [0.25, 0.25], [0.02, 0.68]]) {
    oval(g, sx * r, sy * r, r * 0.07, r * 0.11);
    g.fill();
  }
  if (leaf) {
    g.fillStyle = '#4b9a45';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.62;
      g.beginPath();
      g.ellipse(Math.cos(a) * r * 0.4, -r * 0.62 + Math.sin(a) * r * 0.22, r * 0.42, r * 0.15, a, 0, TAU);
      g.fill();
    }
  }
  g.fillStyle = 'rgba(255,255,255,.75)';
  g.beginPath();
  g.ellipse(-r * 0.4, -r * 0.45, r * 0.22, r * 0.11, -0.7, 0, TAU);
  g.fill();
  g.restore();
}

function dollop(g: Ctx, x: number, y: number, r: number) {
  g.fillStyle = 'rgba(150,80,110,.24)';
  oval(g, x + r * 0.3, y + r * 0.35, r, r * 0.92);
  g.fill();
  g.fillStyle = '#fffdf8';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    oval(g, x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.42, r * 0.56);
    g.fill();
  }
  g.strokeStyle = 'rgba(190,120,140,.4)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.arc(x, y, r * 0.5, 0.4, 4.2);
  g.stroke();
  g.fillStyle = '#fff';
  oval(g, x - r * 0.2, y - r * 0.25, r * 0.3);
  g.fill();
}

/** pop：剛被放回去的那塊會彈一下，piece id → 0～1 */
export function drawCake(g: Ctx, cake: Disc, pieces: Piece[], pop: (id: number) => number = () => 0) {
  const here = pieces.filter((p) => p.state === 'cake').sort((a, b) => a.y - b.y);
  if (!here.length) return;
  const ids = new Set(here.map((p) => p.id));
  g.save();
  // 影子只畫還在的部分
  g.fillStyle = 'rgba(50,30,80,.22)';
  g.beginPath();
  for (const p of here) {
    corners(p, cake).forEach((c, i) => (i ? g.lineTo(c.x + 15, c.y + 9) : g.moveTo(c.x + 15, c.y + 9)));
    g.closePath();
  }
  g.fill();
  for (const p of here) {
    const lift = pop(p.id) * 14;
    g.save();
    g.translate(0, -lift);
    const cs = corners(p, cake, ids);
    for (let i = 0; i < cs.length; i++) {
      const a = cs[i];
      const b = cs[(i + 1) % cs.length];
      // 只有朝下的面看得到
      if (b.x - a.x < 0 && !a.hidden) wall(g, a, b, p.id * 10 + i);
    }
    g.beginPath();
    cs.forEach((c, i) => (i ? g.lineTo(c.x, c.y - CAKE_H) : g.moveTo(c.x, c.y - CAKE_H)));
    g.closePath();
    g.fillStyle = CREAM_TOP;
    g.strokeStyle = CREAM_TOP;
    g.lineWidth = 0.8;
    g.fill();
    g.stroke();
    if (p.ring === 0) {
      const edge = g.createRadialGradient(cake.x, cake.y - CAKE_H, cake.r * 0.8, cake.x, cake.y - CAKE_H, cake.r);
      edge.addColorStop(0, 'rgba(226,150,160,0)');
      edge.addColorStop(1, 'rgba(226,150,160,.32)');
      g.fillStyle = edge;
      g.fill();
    }
    g.restore();
  }
  // 裝飾最後一起畫，才不會被隔壁那塊的上緣切到
  for (const p of here) {
    const y = p.y - CAKE_H - pop(p.id) * 14;
    if (p.ring === 0) {
      const k = 1.06;
      const dx = cake.x + (p.x - cake.x) * k;
      const dy = y + (p.y - cake.y) * (k - 1);
      dollop(g, dx, dy, 9.4);
      if (p.id % 2 === 0) strawberry(g, dx, dy - 4.5, 8.4, 0.3 + Math.sin(p.id) * 0.9);
    } else if (p.ring === 1) {
      if (p.id % 2 === 0) {
        g.fillStyle = '#6fae52';
        g.beginPath();
        g.ellipse(p.x, y, 6, 2.8, p.id, 0, TAU);
        g.fill();
        g.fillStyle = '#d02f3f';
        oval(g, p.x + 4, y + 2, 2.6);
        g.fill();
        oval(g, p.x - 1, y + 4, 2.3);
        g.fill();
      } else {
        g.fillStyle = 'rgba(214,60,80,.75)';
        for (let i = 0; i < 4; i++) {
          oval(g, p.x + (noise(p.id + i) - 0.5) * 15, y + (noise(p.id * 3 + i) - 0.5) * 12, 1.2);
          g.fill();
        }
      }
    } else {
      const lead = here.filter((o) => o.ring === 2);
      if (p !== lead[lead.length - 1]) continue;
      const cy = cake.y - CAKE_H - pop(p.id) * 14;
      const mx = lead.reduce((s, o) => s + o.x, 0) / lead.length;
      const my = lead.reduce((s, o) => s + o.y, 0) / lead.length - cake.y + cy;
      dollop(g, mx, my + 2, 15);
      strawberry(g, mx, my - 7, 15, 0.25, true);
    }
  }
  g.restore();
}

/** 被扛走或掉在桌上的那一塊 */
export function drawCrumb(g: Ctx, id: number, x: number, y: number, scale = 1, angle = 0) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.fillStyle = 'rgba(46,18,52,.3)';
  oval(g, 3, 4.5, 8.5, 5.5);
  g.fill();
  g.rotate(angle + (noise(id) - 0.5) * 0.6);
  g.fillStyle = SPONGE_DARK;
  g.beginPath();
  g.moveTo(-7.5, -1);
  g.lineTo(7, -2.5);
  g.lineTo(6.5, 5.5);
  g.lineTo(-6.5, 6.5);
  g.closePath();
  g.fill();
  g.fillStyle = SPONGE;
  g.fillRect(-7, -1.4, 13.6, 4.8);
  g.fillStyle = '#e85055';
  g.fillRect(-7, 0.6, 13.6, 1.7);
  g.fillStyle = CREAM_TOP;
  g.beginPath();
  g.ellipse(-0.4, -3, 8, 4.2, -0.06, 0, TAU);
  g.fill();
  if (id % 2 === 0) strawberry(g, 0, -5, 5, 0.6);
  g.restore();
}
